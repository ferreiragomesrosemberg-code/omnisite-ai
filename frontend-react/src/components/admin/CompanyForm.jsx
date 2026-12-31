import { useState } from "react";
import { Plus, Upload, Camera, Video, Image as ImageIcon, Palette, Trash2, Copy, Layers, X, Store, Truck, Tag, Flame, Sparkles, Loader2, Search, Stethoscope, Users, Wrench } from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "../../services/api";
import { useDialog } from "../ui/DialogProvider";

export default function CompanyForm({
  form,
  setForm,
  editingSlug,
  role = "owner",
  token,
  feedback,
  onSubmit,
}) {
  const dialog = useDialog();
  const isSuperAdmin = role === "admin";
  const isClinic = form.business_type === "clinic";
  const isWorkshop = form.business_type === "workshop";
  const isSalon = form.business_type === "salon";
  const isBookingMode = isClinic || isWorkshop || isSalon;
  const [importingMenu, setImportingMenu] = useState(false);
  const [importCategoryHint, setImportCategoryHint] = useState("");
  const [importFeedback, setImportFeedback] = useState({ type: "", text: "" });
  const [selectedAdminCategory, setSelectedAdminCategory] = useState("Todos");
  const [itemSearch, setItemSearch] = useState("");
  const [editingCategoryIdx, setEditingCategoryIdx] = useState(null);

  async function handleImportMenuPhoto(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";
    setImportingMenu(true);
    setImportFeedback({ type: "", text: "" });
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (importCategoryHint.trim()) {
        fd.append("default_category", importCategoryHint.trim());
      }
      const res = await fetch(`${API_BASE_URL}/companies/import-menu-image`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Não foi possível ler a imagem do cardápio.");
      }
      const imported = Array.isArray(data.items) ? data.items : [];
      if (imported.length === 0) {
        throw new Error("Nenhum item identificado na foto.");
      }
      setForm((prev) => {
        // Remove o 1º item vazio inicial se o usuário ainda não preencheu nada
        const existing = prev.services.filter(
          (s) => (s.title || "").trim() !== "" || (s.price || "").trim() !== "" || (s.options || []).length > 0
        );
        return {
          ...prev,
          services: [...existing, ...imported],
        };
      });
      setImportFeedback({
        type: "ok",
        text: `✨ ${imported.length} ${imported.length === 1 ? "item lido" : "itens lidos"} da foto com IA! Confira os novos itens abaixo e clique em "Salvar Empresa".`,
      });
      const importedCats = [...new Set(imported.map((i) => (i.category || "").trim()).filter(Boolean))];
      if (importedCats.length === 1) {
        setSelectedAdminCategory(importedCats[0]);
      } else {
        setSelectedAdminCategory("Todos");
      }
      setItemSearch("");
    } catch (err) {
      setImportFeedback({ type: "error", text: err.message });
    } finally {
      setImportingMenu(false);
    }
  }
  async function uploadFile(file) {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`${API_BASE_URL}/upload/`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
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
      dialog.toast({ title: "Falha no envio", message: err.message, tone: "error" });
    }
  }

  async function handleServiceUpload(e, index) {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const url = await uploadFile(file);
      updateService(index, "image_url", url);
    } catch (err) {
      dialog.toast({ title: "Falha no envio", message: err.message, tone: "error" });
    }
  }

  function updateService(index, key, value) {
    setForm((prev) => {
      const updated = [...prev.services];
      updated[index] = { ...updated[index], [key]: value };
      return { ...prev, services: updated };
    });
  }

  function duplicateService(index) {
    setForm((prev) => {
      const original = prev.services[index];
      const cloned = {
        ...original,
        title: original.title ? `${original.title} (Cópia)` : "",
        options: (original.options || []).map((o) => ({ ...o })),
      };
      const updated = [...prev.services];
      updated.splice(index + 1, 0, cloned);
      return { ...prev, services: updated };
    });
  }

  function addOption(serviceIndex, presetOptions = null) {
    setForm((prev) => {
      const updated = [...prev.services];
      const current = updated[serviceIndex].options || [];
      const toAdd = presetOptions || [{ name: "", price: "", description: "" }];
      updated[serviceIndex] = {
        ...updated[serviceIndex],
        options: [...current, ...toAdd],
      };
      return { ...prev, services: updated };
    });
  }

  function updateOption(serviceIndex, optIndex, key, value) {
    setForm((prev) => {
      const updated = [...prev.services];
      const opts = [...(updated[serviceIndex].options || [])];
      opts[optIndex] = { ...opts[optIndex], [key]: value };
      updated[serviceIndex] = { ...updated[serviceIndex], options: opts };
      return { ...prev, services: updated };
    });
  }

  function removeOption(serviceIndex, optIndex) {
    setForm((prev) => {
      const updated = [...prev.services];
      const opts = (updated[serviceIndex].options || []).filter((_, i) => i !== optIndex);
      updated[serviceIndex] = { ...updated[serviceIndex], options: opts };
      return { ...prev, services: updated };
    });
  }

  function addDeliveryZone() {
    setForm((prev) => ({
      ...prev,
      delivery_zones: [...(prev.delivery_zones || []), { name: "", fee: "" }],
    }));
  }

  function updateDeliveryZone(zoneIndex, key, value) {
    setForm((prev) => {
      const zones = [...(prev.delivery_zones || [])];
      zones[zoneIndex] = { ...zones[zoneIndex], [key]: value };
      return { ...prev, delivery_zones: zones };
    });
  }

  function removeDeliveryZone(zoneIndex) {
    setForm((prev) => ({
      ...prev,
      delivery_zones: (prev.delivery_zones || []).filter((_, i) => i !== zoneIndex),
    }));
  }

  function addCoupon(preset = null) {
    setForm((prev) => ({
      ...prev,
      coupons: [
        ...(prev.coupons || []),
        preset || { code: "", discount_type: "percent", value: "10", min_order: "0", is_active: true },
      ],
    }));
  }

  function updateCoupon(couponIndex, key, value) {
    setForm((prev) => {
      const list = [...(prev.coupons || [])];
      list[couponIndex] = { ...list[couponIndex], [key]: value };
      return { ...prev, coupons: list };
    });
  }

  function removeCoupon(couponIndex) {
    setForm((prev) => ({
      ...prev,
      coupons: (prev.coupons || []).filter((_, i) => i !== couponIndex),
    }));
  }

  function addPromotion(preset = null) {
    setForm((prev) => ({
      ...prev,
      promotions: [
        ...(prev.promotions || []),
        preset || {
          badge: "Combo da Semana",
          title: "",
          description: "",
          original_price: "",
          price: "",
          image_url: "",
          is_active: true,
        },
      ],
    }));
  }

  function updatePromotion(promoIndex, key, value) {
    setForm((prev) => {
      const list = [...(prev.promotions || [])];
      list[promoIndex] = { ...list[promoIndex], [key]: value };
      return { ...prev, promotions: list };
    });
  }

  function removePromotion(promoIndex) {
    setForm((prev) => ({
      ...prev,
      promotions: (prev.promotions || []).filter((_, i) => i !== promoIndex),
    }));
  }

  async function handlePromotionUpload(e, index) {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const url = await uploadFile(file);
      updatePromotion(index, "image_url", url);
    } catch (err) {
      dialog.toast({ title: "Falha no envio", message: err.message, tone: "error" });
    }
  }

  function addTeamMember(template = null) {
    setForm((prev) => ({
      ...prev,
      team_members: [
        ...(prev.team_members || []),
        template || {
          name: "",
          specialty: "",
          registration: "",
          schedule_note: "",
          bio: "",
          photo_url: "",
          is_active: true,
        },
      ],
    }));
  }

  function updateTeamMember(index, field, value) {
    setForm((prev) => {
      const list = [...(prev.team_members || [])];
      list[index] = { ...list[index], [field]: value };
      return { ...prev, team_members: list };
    });
  }

  function removeTeamMember(index) {
    setForm((prev) => ({
      ...prev,
      team_members: (prev.team_members || []).filter((_, i) => i !== index),
    }));
  }

  async function handleTeamPhotoUpload(e, index) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await uploadFile(file);
      updateTeamMember(index, "photo_url", url);
    } catch (err) {
      dialog.toast({ title: "Falha no envio", message: err.message, tone: "error" });
    }
  }

  function applyClinicDemoTemplate() {
    setForm((prev) => ({
      ...prev,
      name: prev.name || "Clínica Vida Plena",
      slug: prev.slug || "clinica-vida-plena",
      tagline: "Consultas, Exames, Ultrassonografia e Medicina do Trabalho com atendimento humanizado",
      business_type: "clinic",
      primary_color: "emerald",
      section_title: "Especialidades & Exames",
      hours: "Seg a Sex 07:30 às 18:00 • Sáb 08:00 às 12:00",
      address: "Av. Municipal, 1200 - Centro, Pontes e Lacerda - MT",
      phone: "(65) 99900-0000",
      booking_slot_minutes: 30,
      insurance_plans: "Particular, Cartão de Desconto Próprio, Unimed, Pax",
      auto_hours_enabled: true,
      auto_hours_timezone: "America/Cuiaba",
      auto_hours_schedule: {
        mon: { enabled: true, open: "08:00", close: "18:00" },
        tue: { enabled: true, open: "08:00", close: "18:00" },
        wed: { enabled: true, open: "08:00", close: "18:00" },
        thu: { enabled: true, open: "08:00", close: "18:00" },
        fri: { enabled: true, open: "08:00", close: "18:00" },
        sat: { enabled: true, open: "08:00", close: "12:00" },
        sun: { enabled: false, open: "08:00", close: "12:00" },
      },
      menu_note:
        "Retorno gratuito em até 15 dias nas consultas particulares • Exames de sangue (glicemia/colesterol): jejum de 8h a 12h (água liberada) • Exame Toxicológico CNH sem necessidade de jejum.",
      ai_prompt_context:
        "Atenda com acolhimento e clareza. Sempre informe se o exame precisa de jejum quando perguntado. Retorno gratuito em até 15 dias. Para urgências graves, oriente ir ao pronto-socorro/UPA.",
      promotions: [
        {
          badge: "Check-up Completo",
          title: "Pacote Check-up Saúde Total",
          description: "Consulta com Clínico Geral + Hemograma, Glicemia, Colesterol, Triglicerídeos, TSH + Eletrocardiograma (ECG).",
          original_price: "R$ 380,00",
          price: "R$ 269,00",
          image_url: "",
          is_active: true,
        },
      ],
      team_members: [
        {
          name: "Dr. Rafael Mendes",
          specialty: "Clínico Geral & Medicina do Trabalho",
          registration: "CRM-MT 10452",
          schedule_note: "Seg a Sex • 08h às 17h",
          bio: "Mais de 12 anos cuidando de famílias, check-ups preventivos e exames ocupacionais (ASO) para empresas da região.",
          photo_url: "",
          is_active: true,
        },
        {
          name: "Dra. Camila Santana",
          specialty: "Ginecologia, Obstetrícia & Ultrassonografia",
          registration: "CRM-MT 11890",
          schedule_note: "Ter e Qui • 08h às 17h",
          bio: "Acompanhamento pré-natal humanizado, saúde da mulher e ultrassonografia obstétrica e geral com laudo na hora.",
          photo_url: "",
          is_active: true,
        },
        {
          name: "Dr. Henrique Costa",
          specialty: "Cardiologia & Eletrocardiograma",
          registration: "CRM-MT 09731",
          schedule_note: "Qua e Sex • 08h às 16h",
          bio: "Especialista em avaliação cardiológica, controle de pressão arterial, risco cirúrgico e atestado para atividades físicas.",
          photo_url: "",
          is_active: true,
        },
      ],
      services: [
        {
          title: "Consulta Clínico Geral",
          category: "Consultas",
          price: "R$ 160,00",
          options: [],
          image_url: "",
          description: "Avaliação completa, solicitação de exames e retorno gratuito em até 15 dias.",
          is_available: true,
        },
        {
          title: "Consulta Cardiologia + ECG",
          category: "Consultas",
          price: "R$ 240,00",
          options: [
            { name: "Somente Consulta", price: "R$ 220,00", description: "Avaliação cardiológica completa" },
            { name: "Consulta + Eletrocardiograma", price: "R$ 260,00", description: "Com laudo no mesmo dia" },
          ],
          image_url: "",
          description: "Risco cirúrgico, check-up do coração e controle de pressão arterial.",
          is_available: true,
        },
        {
          title: "Consulta Ginecologia & Pré-Natal",
          category: "Consultas",
          price: "R$ 220,00",
          options: [],
          image_url: "",
          description: "Saúde da mulher, preventivo e acompanhamento gestacional completo.",
          is_available: true,
        },
        {
          title: "Ultrassonografia",
          category: "Exames & Imagem",
          price: "R$ 150,00",
          options: [
            { name: "Abdome Total", price: "R$ 170,00", description: "Jejum de 6h e bexiga cheia" },
            { name: "Obstétrica / Gestante", price: "R$ 160,00", description: "Sem preparo especial" },
            { name: "Tireoide ou Pélvica", price: "R$ 150,00", description: "Laudo entregue na hora" },
          ],
          image_url: "",
          description: "Exame de imagem de alta resolução com laudo imediato.",
          is_available: true,
        },
        {
          title: "Exames Laboratoriais (Sangue / Urina)",
          category: "Exames & Imagem",
          price: "A partir de R$ 25,00",
          options: [
            { name: "Hemograma Completo", price: "R$ 28,00", description: "Coleta rápida na clínica" },
            { name: "Pacote Sangue Básico (6 exames)", price: "R$ 95,00", description: "Jejum de 8h a 12h" },
          ],
          image_url: "",
          description: "Coleta na própria clínica das 07h30 às 10h30 com resultado online.",
          is_available: true,
        },
        {
          title: "Exame Toxicológico (CNH C, D e E)",
          category: "Medicina do Trabalho",
          price: "R$ 145,00",
          options: [],
          image_url: "",
          description: "Coleta rápida para renovação de CNH e admissão de motoristas. Não precisa jejum.",
          is_available: true,
        },
        {
          title: "ASO — Admissional / Demissional / Periódico",
          category: "Medicina do Trabalho",
          price: "R$ 85,00",
          options: [
            { name: "ASO Clínico Simples", price: "R$ 85,00", description: "Emissão rápida no mesmo dia" },
            { name: "ASO + Audiometria", price: "R$ 135,00", description: "Para empresas e indústrias" },
          ],
          image_url: "",
          description: "Atestado de Saúde Ocupacional completo para empresas e trabalhadores.",
          is_available: true,
        },
      ],
    }));
  }

  function applyWorkshopDemoTemplate() {
    setForm((prev) => ({
      ...prev,
      name: prev.name || "Auto Center Rondon",
      slug: prev.slug || "auto-center-rondon",
      tagline: "Mecânica Geral, Caminhonetes Diesel, Alinhamento 3D, Scanner OBD-II e Ar-Condicionado",
      business_type: "workshop",
      primary_color: "amber",
      theme_mode: "dark",
      layout_style: "editorial",
      section_title: "Serviços & Revisões",
      hours: "Seg a Sex 07:30 às 18:00 • Sáb 08:00 às 12:00",
      address: "Av. Marechal Rondon, 1450 - Centro, Pontes e Lacerda - MT",
      phone: "(65) 99911-0000",
      booking_slot_minutes: 60,
      insurance_plans: "Carros Passeio/Flex, Caminhonetes Diesel (Hilux, S10, Ranger, Toro), Utilitários",
      auto_hours_enabled: true,
      auto_hours_timezone: "America/Cuiaba",
      auto_hours_schedule: {
        mon: { enabled: true, open: "08:00", close: "18:00" },
        tue: { enabled: true, open: "08:00", close: "18:00" },
        wed: { enabled: true, open: "08:00", close: "18:00" },
        thu: { enabled: true, open: "08:00", close: "18:00" },
        fri: { enabled: true, open: "08:00", close: "18:00" },
        sat: { enabled: true, open: "08:00", close: "12:00" },
        sun: { enabled: false, open: "08:00", close: "12:00" },
      },
      menu_note:
        "Serviços com garantia de 90 dias • Orçamento aprovado antes de qualquer troca de peça • Diagnóstico por Scanner abatido do valor se o reparo for feito conosco!",
      ai_prompt_context:
        "Atenda como consultor técnico transparente. Passe valores tabelados para troca de óleo, alinhamento, scanner e ar-condicionado. Para barulhos ou falhas complexas, peça modelo/ano do veículo e agende avaliação técnica. Se houver luz vermelha de óleo ou temperatura acesa, oriente NÃO rodar com o veículo por segurança.",
      promotions: [
        {
          badge: "Combo Viagem Segura",
          title: "Alinhamento 3D + Balanceamento + Check-up 20 Itens",
          description: "Alinhamento computadorizado, balanceamento das 4 rodas, rodízio + revisão de fluidos, freios e suspensão.",
          original_price: "R$ 240,00",
          price: "R$ 169,00",
          image_url: "",
          is_active: true,
        },
      ],
      team_members: [
        {
          name: "Carlos Eduardo",
          specialty: "Mecânico Chefe • Motor, Injeção & Diesel",
          registration: "15 anos de experiência",
          schedule_note: "Seg a Sex • 08h às 18h",
          bio: "Especialista em revisão preventiva, caminhonetes diesel, correias e diagnóstico avançado com scanner.",
          photo_url: "",
          is_active: true,
        },
        {
          name: "Marcos Vinícius",
          specialty: "Alinhamento 3D, Suspensão & Freios",
          registration: "Especialista em Undercar",
          schedule_note: "Seg a Sáb • 08h às 17h",
          bio: "Foco em suspensão reforçada para estradas da região, amortecedores, buchas, freios e geometria 3D.",
          photo_url: "",
          is_active: true,
        },
        {
          name: "Lucas Ferreira",
          specialty: "Auto Elétrica & Ar-Condicionado Automotivo",
          registration: "Técnico Certificado",
          schedule_note: "Seg a Sex • 08h às 18h",
          bio: "Diagnóstico elétrico, alternador, bateria, higienização e recarga de gás do ar-condicionado.",
          photo_url: "",
          is_active: true,
        },
      ],
      services: [
        {
          title: "Troca de Óleo + Filtro",
          category: "Revisão & Troca de Óleo",
          price: "",
          options: [
            { name: "Carro Passeio / Flex (5W30 / 10W40)", price: "R$ 220,00", description: "Óleo sintético/semissintético + filtro de óleo" },
            { name: "Caminhonete Diesel (Hilux, S10, Ranger)", price: "R$ 490,00", description: "Óleo diesel linha pesada + filtro de óleo" },
          ],
          image_url: "",
          description: "Troca completa com conferência gratuita de água, fluido de freio e calibragem dos pneus.",
          is_available: true,
        },
        {
          title: "Alinhamento 3D + Balanceamento",
          category: "Alinhamento & Suspensão",
          price: "",
          options: [
            { name: "Carros de Passeio", price: "R$ 120,00", description: "Alinhamento dianteiro + balanceamento 4 rodas" },
            { name: "Caminhonetes / SUVs", price: "R$ 160,00", description: "Geometria completa + balanceamento 4 rodas" },
          ],
          image_url: "",
          description: "Evita desgaste irregular dos pneus e deixa a direção firme e segura na estrada.",
          is_available: true,
        },
        {
          title: "Diagnóstico com Scanner Automotivo (OBD-II)",
          category: "Diagnóstico & Elétrica",
          price: "R$ 110,00",
          options: [],
          image_url: "",
          description: "Leitura completa de luz de injeção, ABS, airbag e sensores eletrônicos. Valor abatido se fechar o reparo conosco!",
          is_available: true,
        },
        {
          title: "Revisão de Freios (Pastilhas & Fluido)",
          category: "Freios & Segurança",
          price: "A partir de R$ 150,00",
          options: [],
          image_url: "",
          description: "Avaliação de pastilhas, discos, lonas e fluido de freio com orçamento transparente antes da troca.",
          is_available: true,
        },
        {
          title: "Ar-Condicionado Automotivo",
          category: "Ar-Condicionado",
          price: "",
          options: [
            { name: "Higienização + Filtro de Cabine", price: "R$ 130,00", description: "Elimina mau cheiro e bactérias" },
            { name: "Recarga de Gás + Teste de Vazamento", price: "R$ 260,00", description: "Ar gelando forte pro calor de MT" },
          ],
          image_url: "",
          description: "Manutenção completa do ar-condicionado de carros e caminhonetes.",
          is_available: true,
        },
        {
          title: "Avaliação Mecânica / Suspensão / Barulhos",
          category: "Alinhamento & Suspensão",
          price: "Sob orçamento",
          options: [],
          image_url: "",
          description: "Inspeção no elevador (amortecedores, pivôs, buchas, correias e motor) com orçamento detalhado no WhatsApp.",
          is_available: true,
        },
      ],
    }));
  }

  // Garante que o formulário envie usando os headers já autenticados (import utilizado no pai)
  void getAuthHeaders;

  return (
    <form onSubmit={onSubmit} className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
      <div className="p-6 md:p-8 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-extrabold text-slate-900">
            {editingSlug ? `Editando: ${form.name}` : "Cadastrar Nova Empresa"}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Personalize visual, mídias, cardápio/serviços, equipe e atendimento com IA.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && !editingSlug && (
            <>
              <button
                type="button"
                onClick={applyClinicDemoTemplate}
                className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition"
                title="Preenche automaticamente um modelo completo de Clínica Geral pronto para salvar e testar!"
              >
                <Stethoscope className="w-4 h-4" /> Modelo Clínica
              </button>
              <button
                type="button"
                onClick={applyWorkshopDemoTemplate}
                className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer transition"
                title="Preenche automaticamente um modelo completo de Oficina / Auto Center pronto para salvar e testar!"
              >
                <Wrench className="w-4 h-4" /> Modelo Auto Center
              </button>
            </>
          )}
          {editingSlug && (
            <span className="px-3 py-1 bg-amber-100 text-amber-800 text-xs font-bold rounded-full">
              Modo Edição
            </span>
          )}
        </div>
      </div>

      {/* Dados básicos */}
      <div className="p-6 md:p-8 border-b border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-6">
        {isSuperAdmin && (
          <div className="md:col-span-2">
            <label className="block text-xs font-bold uppercase text-slate-600 mb-2">
              Tipo de Negócio (Exclusivo Super-Admin — adapta Site, Painel e IA automaticamente)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
              {[
                { id: "delivery", title: "🛵 Delivery / Bar / Restaurante", desc: "Cardápio, carrinho, motoboy e comanda" },
                { id: "retail", title: "🛍️ Loja / Varejo", desc: "Vitrine de produtos, variações e Pix" },
                { id: "salon", title: "✂️ Barbearia / Salão", desc: "Agendamento de horários, profissionais e serviços" },
                { id: "clinic", title: "🏥 Clínica / Saúde", desc: "Agendamento de consultas, exames e convênios" },
                { id: "workshop", title: "🔧 Oficina / Auto Center", desc: "Agenda de pátio, OS, scanner e IA técnica" },
              ].map((bt) => {
                const selected = (form.business_type || "delivery") === bt.id;
                return (
                  <button
                    key={bt.id}
                    type="button"
                    onClick={() =>
                      setForm((prev) => {
                        const next = { ...prev, business_type: bt.id };
                        // Se mudou para agenda (clínica, oficina ou barbearia/salão) e estava no padrão noturno, ajusta p/ comercial
                        if (
                          (bt.id === "clinic" || bt.id === "workshop" || bt.id === "salon") &&
                          prev.auto_hours_schedule?.tue?.open === "18:00" &&
                          prev.auto_hours_schedule?.tue?.close === "22:40"
                        ) {
                          next.auto_hours_schedule = {
                            mon: { enabled: true, open: "08:00", close: "18:00" },
                            tue: { enabled: true, open: "08:00", close: "18:00" },
                            wed: { enabled: true, open: "08:00", close: "18:00" },
                            thu: { enabled: true, open: "08:00", close: "18:00" },
                            fri: { enabled: true, open: "08:00", close: "18:00" },
                            sat: { enabled: true, open: "08:00", close: "12:00" },
                            sun: { enabled: false, open: "08:00", close: "12:00" },
                          };
                        }
                        return next;
                      })
                    }
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      selected
                        ? "bg-blue-50 border-blue-500 ring-2 ring-blue-500/20"
                        : "bg-white border-slate-200 hover:bg-slate-50"
                    }`}
                  >
                    <p className="text-xs font-extrabold text-slate-900">{bt.title}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{bt.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {isBookingMode && (
          <div className="md:col-span-2 p-4 rounded-xl bg-cyan-50/60 border border-cyan-200 grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-cyan-900 mb-1.5">
                ⏱️ Tempo por Atendimento (Intervalo da Agenda)
              </label>
              <select
                value={form.booking_slot_minutes || (isWorkshop ? 60 : 30)}
                onChange={(e) => setForm({ ...form, booking_slot_minutes: Number(e.target.value) })}
                className="w-full px-3 py-2 rounded-xl border border-cyan-300 bg-white text-sm font-semibold outline-none"
              >
                <option value={15}>15 minutos</option>
                <option value={20}>20 minutos</option>
                <option value={30}>30 minutos (padrão clínica)</option>
                <option value={45}>45 minutos</option>
                <option value={60}>60 minutos (padrão oficina)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-bold uppercase text-cyan-900 mb-1.5">
                {isWorkshop
                  ? "🚗 Veículos / Linhas Atendidas (separe por vírgula)"
                  : "💳 Convênios / Cartões Aceitos (separe por vírgula)"}
              </label>
              <input
                type="text"
                placeholder={
                  isWorkshop
                    ? "Ex: Carros Flex/Gasolina, Caminhonetes Diesel (Hilux, S10, Ranger), Utilitários"
                    : "Ex: Particular, Unimed, Pax, Cartão de Todos"
                }
                value={form.insurance_plans || ""}
                onChange={(e) => setForm({ ...form, insurance_plans: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-cyan-300 bg-white text-sm outline-none"
              />
            </div>
          </div>
        )}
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

      {/* Personalização visual */}
      <div className="p-6 md:p-8 border-b border-slate-200 bg-blue-50/30 space-y-6">
        <h3 className="text-sm font-bold uppercase text-slate-700 flex items-center gap-2">
          <Palette className="w-4 h-4 text-blue-600" /> Personalização Visual da Página
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Cor Principal (Preset ou Livre)</label>
            <div className="flex items-center gap-2">
              <select
                value={form.primary_color.startsWith("#") ? "custom" : form.primary_color}
                onChange={(e) => {
                  if (e.target.value !== "custom") {
                    setForm({ ...form, primary_color: e.target.value });
                  }
                }}
                className="flex-1 px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white outline-none"
              >
                <option value="blue">🔵 Azul Profissional</option>
                <option value="emerald">🟢 Verde Esmeralda</option>
                <option value="amber">🟠 Laranja / Âmbar</option>
                <option value="rose">🔴 Vermelho / Rosa</option>
                <option value="purple">🟣 Roxo Moderno</option>
                <option value="slate">⚫ Grafite / Escuro</option>
                <option value="custom">🎨 Cor Personalizada</option>
              </select>
              <input
                type="color"
                value={form.primary_color.startsWith("#") ? form.primary_color : "#2563eb"}
                onChange={(e) => setForm({ ...form, primary_color: e.target.value })}
                title="Escolher cor livre"
                className="w-11 h-10 p-1 rounded-xl border border-slate-300 bg-white cursor-pointer"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Tema do Site Público</label>
            <select
              value={form.theme_mode || "light"}
              onChange={(e) => setForm({ ...form, theme_mode: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm bg-white outline-none"
            >
              <option value="light">☀️ Modo Claro (Padrão)</option>
              <option value="dark">🌙 Modo Escuro (Dark Mode)</option>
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

        {/* Seletor de Layout Visual da Página (livre para Dono e Super-Admin) */}
        <div>
          <label className="block text-xs font-bold uppercase text-slate-600 mb-2">
            ✨ Modelo de Layout da Página (Troque em 1 clique e teste qual combina mais)
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                id: "classic",
                name: "Clássico Central",
                desc: "Banner no topo, título centralizado e grade em 3 colunas.",
                preview: (
                  <div className="h-14 rounded-lg bg-slate-100 border border-slate-200 p-1.5 flex flex-col gap-1">
                    <div className="h-4 rounded bg-slate-300 w-full" />
                    <div className="h-1.5 rounded bg-slate-400 w-1/2 mx-auto" />
                    <div className="grid grid-cols-3 gap-1 flex-1">
                      <div className="rounded bg-white border border-slate-200" />
                      <div className="rounded bg-white border border-slate-200" />
                      <div className="rounded bg-white border border-slate-200" />
                    </div>
                  </div>
                ),
              },
              {
                id: "hero_cover",
                name: "Capa Impacto (App)",
                desc: "Capa cheia com texto sobreposto e cards horizontais estilo app.",
                preview: (
                  <div className="h-14 rounded-lg bg-slate-100 border border-slate-200 p-1.5 flex flex-col gap-1">
                    <div className="h-6 rounded bg-slate-800 p-1 flex flex-col justify-end gap-0.5">
                      <div className="h-1.5 rounded bg-white/90 w-2/3" />
                      <div className="h-1 rounded bg-white/50 w-1/2" />
                    </div>
                    <div className="grid grid-cols-2 gap-1 flex-1">
                      <div className="rounded bg-white border border-slate-200 flex items-center justify-between px-1">
                        <div className="h-1.5 bg-slate-300 w-1/2 rounded" />
                        <div className="w-3 h-3 rounded bg-slate-200" />
                      </div>
                      <div className="rounded bg-white border border-slate-200 flex items-center justify-between px-1">
                        <div className="h-1.5 bg-slate-300 w-1/2 rounded" />
                        <div className="w-3 h-3 rounded bg-slate-200" />
                      </div>
                    </div>
                  </div>
                ),
              },
              {
                id: "editorial",
                name: "Editorial / Vitrine",
                desc: "Topo dividido (texto + foto lado a lado) e cards amplos em 2 colunas.",
                preview: (
                  <div className="h-14 rounded-lg bg-slate-100 border border-slate-200 p-1.5 flex flex-col gap-1">
                    <div className="grid grid-cols-2 gap-1 h-6">
                      <div className="flex flex-col justify-center gap-0.5">
                        <div className="h-1.5 rounded bg-slate-500 w-4/5" />
                        <div className="h-1 rounded bg-slate-300 w-3/5" />
                      </div>
                      <div className="rounded bg-slate-300" />
                    </div>
                    <div className="grid grid-cols-2 gap-1 flex-1">
                      <div className="rounded bg-white border border-slate-200" />
                      <div className="rounded bg-white border border-slate-200" />
                    </div>
                  </div>
                ),
              },
              {
                id: "compact_menu",
                name: "Cardápio Rápido",
                desc: "Topo enxuto, busca instantânea e lista rápida para pedir/agendar.",
                preview: (
                  <div className="h-14 rounded-lg bg-slate-100 border border-slate-200 p-1.5 flex flex-col gap-1">
                    <div className="h-3 rounded bg-white border border-slate-300 flex items-center px-1 gap-1">
                      <div className="w-2 h-2 rounded-full bg-slate-400" />
                      <div className="h-1 bg-slate-300 w-1/2 rounded" />
                    </div>
                    <div className="h-2.5 rounded-full bg-white border border-slate-200 w-4/5 mx-auto" />
                    <div className="grid grid-cols-2 gap-1 flex-1">
                      <div className="rounded bg-white border border-slate-200" />
                      <div className="rounded bg-white border border-slate-200" />
                    </div>
                  </div>
                ),
              },
            ].map((lt) => {
              const selected = (form.layout_style || "classic") === lt.id;
              return (
                <button
                  key={lt.id}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, layout_style: lt.id }))}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col gap-2 ${
                    selected
                      ? "bg-white border-blue-600 ring-2 ring-blue-500/25 shadow-sm"
                      : "bg-white/80 border-slate-200 hover:bg-white hover:border-slate-300"
                  }`}
                >
                  {lt.preview}
                  <div>
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-extrabold text-slate-900">{lt.name}</p>
                      {selected && (
                        <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[9px] font-bold">
                          Ativo
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">{lt.desc}</p>
                  </div>
                </button>
              );
            })}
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

        {/* Faixa de Avisos do Modo TV (Rodapé estilo TV de Hospital / Concessionária) */}
        <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
          <label className="block text-xs font-extrabold uppercase text-slate-700">
            📺 Faixa de Avisos do Modo TV (Rodapé Rolante — opcional)
          </label>
          <input
            type="text"
            value={form.tv_ticker_text || ""}
            onChange={(e) => setForm({ ...form, tv_ticker_text: e.target.value })}
            placeholder="Ex: Wi-Fi Grátis: MinhaLoja_5G • Aceitamos Pix e Cartões • Agende ou peça pelo QR Code ao lado!"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm outline-none focus:border-emerald-500"
          />
          <p className="text-[11px] text-slate-500">
            Dica: separe vários avisos usando <strong>•</strong> (bolinha) ou <strong>|</strong>. Atualiza na TV da sala de espera / salão automaticamente pela nuvem, sem pen-drive!
          </p>
        </div>

        {/* Avatar Personalizado da IA — Bônus Exclusivo Super-Admin */}
        {isSuperAdmin && (
          <div className="p-4 rounded-2xl bg-gradient-to-r from-indigo-50/90 via-white to-emerald-50/70 border border-indigo-200 flex flex-col sm:flex-row items-start sm:items-center gap-4">
            <div className="w-16 h-16 rounded-full border-2 border-indigo-300 bg-slate-900 overflow-hidden flex items-center justify-center shrink-0 shadow">
              {form.ai_avatar_url ? (
                <img src={form.ai_avatar_url} alt="Avatar IA" className="w-full h-full object-cover" />
              ) : (
                <Sparkles className="w-6 h-6 text-emerald-400" />
              )}
            </div>
            <div className="flex-1 w-full space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-extrabold uppercase text-indigo-950">
                  🤖 Avatar Personalizado da IA (Bônus • Exclusivo Super-Admin)
                </p>
                <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 text-[10px] font-bold">
                  VIP / Bônus
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                <input
                  type="text"
                  placeholder="Nome da Atendente IA (ex: Clara, Léo, Ayla)"
                  value={form.ai_avatar_name || ""}
                  onChange={(e) => setForm({ ...form, ai_avatar_name: e.target.value })}
                  className="md:col-span-4 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold outline-none"
                />
                <input
                  type="text"
                  placeholder="URL da foto do rosto/avatar da IA (ou envie ao lado)"
                  value={form.ai_avatar_url || ""}
                  onChange={(e) => setForm({ ...form, ai_avatar_url: e.target.value })}
                  className="md:col-span-5 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none"
                />
                <label className="md:col-span-3 inline-flex items-center justify-center gap-1.5 text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-xl font-bold cursor-pointer shadow-xs transition">
                  <Camera className="w-3.5 h-3.5" /> Enviar Foto IA
                  <input type="file" accept="image/*" className="hidden" onChange={(e) => handleFieldUpload(e, "ai_avatar_url")} />
                </label>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center pt-1">
                <input
                  type="text"
                  placeholder="🎬 Vídeo curto falando em loop (MP4/WebM — VIP opcional, libera Palco Ao Vivo no chat!)"
                  value={form.ai_avatar_video_url || ""}
                  onChange={(e) => setForm({ ...form, ai_avatar_video_url: e.target.value })}
                  className="md:col-span-9 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs outline-none"
                />
                <label className="md:col-span-3 inline-flex items-center justify-center gap-1.5 text-xs bg-purple-600 hover:bg-purple-700 text-white px-3 py-2 rounded-xl font-bold cursor-pointer shadow-xs transition">
                  <Video className="w-3.5 h-3.5" /> Enviar Vídeo IA
                  <input type="file" accept="video/mp4,video/webm" className="hidden" onChange={(e) => handleFieldUpload(e, "ai_avatar_video_url")} />
                </label>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-indigo-900/75">
                  Quando o vídeo estiver preenchido (ou um WebM <code>*-talking.webm</code>), o site libera o <strong>Holograma VIP Ao Vivo</strong> (só o Super Admin pode ativar!).
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      ai_avatar_name: "Luna",
                      ai_avatar_url: "/media/luna-espetos-avatar.jpg",
                      ai_avatar_video_url: "/media/luna-espetos-talking.webm",
                    }))
                  }
                  className="px-2.5 py-1 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-[11px] font-extrabold cursor-pointer transition"
                  title="Preenche automaticamente o Holograma de Corpo Inteiro da Luna (Espetos & cia) — lembre de clicar em Salvar!"
                >
                  ✨ Aplicar Holograma VIP: Luna (Espetos & cia)
                </button>
              </div>
            </div>
          </div>
        )}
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
        <div className={isBookingMode ? "md:col-span-3" : "md:col-span-2"}>
          <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Endereço</label>
          <input
            type="text"
            placeholder="Ex: Av. Marechal Rondon, 88 - Bela Vista, Pontes e Lacerda - MT"
            value={form.address}
            onChange={(e) => setForm({ ...form, address: e.target.value })}
            className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
          />
          <p className="text-[11px] text-slate-500 mt-1">
            {isBookingMode
              ? "💡 Esse endereço aparece no site, no botão Como Chegar e nas confirmações de agendamento enviadas pela IA."
              : "💡 Incluir Cidade - UF ajuda o QR Code dos motoboys a abrir sempre na cidade certa quando o cliente digita o endereço sem enviar GPS."}
          </p>
        </div>
        {!isBookingMode && (
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Como Receber Pedidos pelo Site?</label>
            <select
              value={form.order_channel}
              onChange={(e) => setForm({ ...form, order_channel: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm bg-white outline-none"
            >
              <option value="whatsapp">Somente WhatsApp (Vitrine segura → fecha no Zap)</option>
              <option value="both">Painel ao Vivo + WhatsApp</option>
              <option value="live">Somente Painel ao Vivo / Impressora</option>
            </select>
          </div>
        )}
        <div>
          <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Instagram (URL ou @perfil)</label>
          <input
            type="text"
            placeholder="Ex: @espetosecia ou https://instagram.com/..."
            value={form.instagram_url}
            onChange={(e) => setForm({ ...form, instagram_url: e.target.value })}
            className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
          />
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs font-bold uppercase text-slate-600 mb-2">Link do Google Maps (Opcional — se vazio usa o Endereço)</label>
          <input
            type="text"
            placeholder="Cole o link de localização do Google Maps"
            value={form.maps_url}
            onChange={(e) => setForm({ ...form, maps_url: e.target.value })}
            className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
          />
        </div>
      </div>

      {/* Status da Loja/Clínica/Oficina e Taxas de Entrega */}
      <div className="p-6 md:p-8 border-b border-slate-200 bg-emerald-50/30 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold uppercase text-slate-700 flex items-center gap-2">
              <Store className="w-4 h-4 text-emerald-600" />{" "}
              {isWorkshop
                ? "Status da Oficina & Grade de Horários"
                : isClinic
                ? "Status da Clínica & Grade de Horários"
                : "Status da Loja & Taxas de Entrega"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isWorkshop
                ? "Controle se a oficina está aberta para atendimento e configure a grade automática de horários."
                : isClinic
                ? "Controle se a clínica está aberta para atendimento presencial e configure a grade automática de horários."
                : "Controle se a loja está aceitando pedidos (no site e no WhatsApp IA) e configure o frete."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setForm((prev) => ({ ...prev, is_open: prev.is_open === false }))}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer shadow-xs ${
              form.is_open === false
                ? "bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-200"
                : "bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700"
            }`}
          >
            {isWorkshop
              ? form.is_open === false
                ? "🔴 Oficina FECHADA (Pausada)"
                : "🟢 Oficina ABERTA (Atendendo)"
              : isClinic
              ? form.is_open === false
                ? "🔴 Clínica FECHADA (Pausada)"
                : "🟢 Clínica ABERTA (Atendendo)"
              : form.is_open === false
              ? "🔴 Loja FECHADA (Pausada)"
              : "🟢 Loja ABERTA (Recebendo Pedidos)"}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className={isBookingMode ? "md:col-span-2" : ""}>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-2">
              Aviso quando estiver fechada (Opcional)
            </label>
            <input
              type="text"
              placeholder={
                isWorkshop
                  ? "Ex: Oficina fechada agora! Atendemos de Seg a Sex das 08h às 18h (você já pode agendar online)."
                  : isClinic
                  ? "Ex: Clínica fechada agora! Atendemos de Seg a Sex das 08h às 18h (você já pode agendar online)."
                  : "Ex: Estamos fechados agora! Abrimos hoje às 18h."
              }
              value={form.closed_message || ""}
              onChange={(e) => setForm({ ...form, closed_message: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm outline-none"
            />
          </div>

          {!isBookingMode && (
            <div>
              <label className="block text-xs font-bold uppercase text-slate-600 mb-2 flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-slate-500" /> Taxa de Entrega (Opcional)
              </label>
              <select
                value={form.delivery_fee_mode || "none"}
                onChange={(e) => setForm({ ...form, delivery_fee_mode: e.target.value })}
                className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-sm bg-white outline-none"
              >
                <option value="none">Sem taxa cadastrada (ou a combinar)</option>
                <option value="fixed">Taxa fixa única para entrega</option>
                <option value="neighborhood">Taxa por bairro (tabela de bairros)</option>
              </select>
            </div>
          )}
        </div>

        {/* Abertura e Fechamento Automático pelo Relógio (Opcional) */}
        <div className="p-4 rounded-xl bg-white border border-emerald-200/80 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(form.auto_hours_enabled)}
                onChange={(e) => setForm((prev) => ({ ...prev, auto_hours_enabled: e.target.checked }))}
                className="mt-1 w-4 h-4 accent-emerald-600"
              />
              <div>
                <p className="text-xs font-extrabold text-slate-800">
                  ⏰ Abrir e fechar loja automaticamente pelo relógio (Opcional)
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Se desativado, a loja obedece apenas o botão manual acima. Se ativado, o site e a IA abrem e fecham sozinhos nos horários escolhidos (e o botão vermelho continua servindo como pausa de emergência).
                </p>
              </div>
            </label>
          </div>

          {form.auto_hours_enabled && (
            <div className="space-y-3 pt-3 border-t border-slate-100">
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="w-full sm:w-auto sm:min-w-[260px]">
                  <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                    Fuso Horário da Cidade
                  </label>
                  <select
                    value={form.auto_hours_timezone || "America/Cuiaba"}
                    onChange={(e) => setForm((prev) => ({ ...prev, auto_hours_timezone: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold outline-none"
                  >
                    <option value="America/Cuiaba">Mato Grosso / MS — Cuiabá (UTC-4)</option>
                    <option value="America/Sao_Paulo">Brasília / SP / RJ / MG / Sul / NE (UTC-3)</option>
                    <option value="America/Manaus">Amazonas / RO / RR — Manaus (UTC-4)</option>
                    <option value="America/Rio_Branco">Acre — Rio Branco (UTC-5)</option>
                    <option value="America/Noronha">Fernando de Noronha (UTC-2)</option>
                  </select>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        auto_hours_schedule: {
                          mon: { enabled: false, open: "18:00", close: "22:40" },
                          tue: { enabled: true, open: "18:00", close: "22:40" },
                          wed: { enabled: true, open: "18:00", close: "22:40" },
                          thu: { enabled: true, open: "18:00", close: "22:40" },
                          fri: { enabled: true, open: "18:00", close: "22:40" },
                          sat: { enabled: true, open: "18:00", close: "22:40" },
                          sun: { enabled: true, open: "18:00", close: "22:40" },
                        },
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[11px] font-bold cursor-pointer"
                  >
                    🍢 Delivery Noite (Ter–Dom 18h–22:40)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        auto_hours_schedule: {
                          mon: { enabled: true, open: "08:00", close: "18:00" },
                          tue: { enabled: true, open: "08:00", close: "18:00" },
                          wed: { enabled: true, open: "08:00", close: "18:00" },
                          thu: { enabled: true, open: "08:00", close: "18:00" },
                          fri: { enabled: true, open: "08:00", close: "18:00" },
                          sat: { enabled: true, open: "08:00", close: "12:00" },
                          sun: { enabled: false, open: "08:00", close: "12:00" },
                        },
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[11px] font-bold cursor-pointer"
                  >
                    🏢 Comercial (Seg–Sex 8h–18h, Sáb 8h–12h)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                {[
                  { key: "mon", label: "Segunda" },
                  { key: "tue", label: "Terça" },
                  { key: "wed", label: "Quarta" },
                  { key: "thu", label: "Quinta" },
                  { key: "fri", label: "Sexta" },
                  { key: "sat", label: "Sábado" },
                  { key: "sun", label: "Domingo" },
                ].map((day) => {
                  const dayCfg = (form.auto_hours_schedule && form.auto_hours_schedule[day.key]) || {
                    enabled: false,
                    open: "18:00",
                    close: "22:40",
                  };
                  return (
                    <div
                      key={day.key}
                      className={`p-2.5 rounded-xl border text-xs space-y-2 transition ${
                        dayCfg.enabled
                          ? "bg-emerald-50/50 border-emerald-200"
                          : "bg-slate-50 border-slate-200 opacity-75"
                      }`}
                    >
                      <label className="flex items-center justify-between gap-2 cursor-pointer">
                        <span className="font-bold text-slate-800">{day.label}</span>
                        <span className="flex items-center gap-1.5 text-[11px] font-semibold">
                          <input
                            type="checkbox"
                            checked={Boolean(dayCfg.enabled)}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                auto_hours_schedule: {
                                  ...(prev.auto_hours_schedule || {}),
                                  [day.key]: { ...dayCfg, enabled: e.target.checked },
                                },
                              }))
                            }
                            className="w-3.5 h-3.5 accent-emerald-600"
                          />
                          {dayCfg.enabled ? "Abre" : "Folga"}
                        </span>
                      </label>
                      {dayCfg.enabled && (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="time"
                            value={dayCfg.open || "18:00"}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                auto_hours_schedule: {
                                  ...(prev.auto_hours_schedule || {}),
                                  [day.key]: { ...dayCfg, open: e.target.value },
                                },
                              }))
                            }
                            className="flex-1 min-w-0 px-1.5 py-1 rounded-md border border-slate-300 bg-white text-[11px] font-semibold outline-none"
                          />
                          <span className="text-slate-400 font-bold">às</span>
                          <input
                            type="time"
                            value={dayCfg.close || "22:40"}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                auto_hours_schedule: {
                                  ...(prev.auto_hours_schedule || {}),
                                  [day.key]: { ...dayCfg, close: e.target.value },
                                },
                              }))
                            }
                            className="flex-1 min-w-0 px-1.5 py-1 rounded-md border border-slate-300 bg-white text-[11px] font-semibold outline-none"
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="text-[11px] text-slate-400">
                Suporta inclusive horários que passam da meia-noite (ex.: 18:00 às 01:00).
              </p>
            </div>
          )}
        </div>

        {/* Chave Pix & Proteção Anti-Trote no Site */}
        <div className="space-y-4 pt-2 border-t border-emerald-200/70">
          <div>
            <label className="block text-xs font-bold uppercase text-slate-600 mb-2">
              {isWorkshop
                ? "Chave Pix Oficial da Oficina (Opcional — informada pela IA para serviços/revisões)"
                : isClinic
                ? "Chave Pix Oficial da Clínica (Opcional — informada pela IA para consultas/exames)"
                : "Chave Pix Oficial da Loja (Opcional — aparece no site e na IA)"}
            </label>
            <input
              type="text"
              placeholder="Ex: CNPJ, celular, e-mail ou chave aleatória"
              value={form.pix_key || ""}
              onChange={(e) => setForm({ ...form, pix_key: e.target.value })}
              className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm outline-none"
            />
          </div>

          {!isBookingMode && (
            <div className="space-y-2.5">
              <div>
                <p className="text-xs font-extrabold uppercase text-slate-700">
                  🛡️ Proteção Anti-Trote para Pedidos pelo Site
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Escolha como validar pedidos feitos direto na vitrine antes de enviar pra cozinha e disparar o Auto-Imprimir:
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {[
                  {
                    id: "none",
                    title: "🔓 Direto no Painel",
                    desc: "Pedido entra direto na fila e imprime sem etapa extra.",
                  },
                  {
                    id: "prepaid_pix",
                    title: "💳 Pix Antecipado",
                    desc: "Mostra sua Chave Pix no checkout e trava a impressão até confirmar o Pix.",
                  },
                  {
                    id: "confirm_all_whatsapp",
                    title: "💬 Confirmar no WhatsApp",
                    desc: "Todo pedido do site envia 'Responda SIM' no Zap (QR Code) antes de ir pra cozinha.",
                  },
                  {
                    id: "smart_shield",
                    title: "🛡️ Escudo Inteligente IA",
                    desc: "Cliente antigo passa direto! Novo ou endereço suspeito confirma 'SIM' no Zap antes de imprimir (15 min ou vai p/ Quarentena).",
                    recommended: true,
                  },
                ].map((opt) => {
                  const activeMode =
                    form.web_order_security_mode && form.web_order_security_mode !== "none"
                      ? form.web_order_security_mode
                      : form.require_prepaid_pix_web
                      ? "prepaid_pix"
                      : "none";
                  const selected = activeMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          web_order_security_mode: opt.id,
                          require_prepaid_pix_web: opt.id === "prepaid_pix",
                        }))
                      }
                      className={`p-3 rounded-xl border text-left transition cursor-pointer flex flex-col justify-between gap-1.5 ${
                        selected
                          ? "bg-emerald-50 border-emerald-600 ring-2 ring-emerald-500/25 shadow-xs"
                          : "bg-white border-slate-200 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-xs font-extrabold text-slate-900 leading-tight">{opt.title}</span>
                        {opt.recommended && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-black shrink-0">
                            Top
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 leading-snug">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {!isBookingMode && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-2">
                  ⏱️ Prazo Padrão de Entrega (Mínimo a Máximo)
                </label>
                <input
                  type="text"
                  placeholder="Ex: 20 a 120 min (deixe vazio se não faz entrega)"
                  value={form.delivery_time_default || ""}
                  onChange={(e) => setForm({ ...form, delivery_time_default: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Informado pela IA quando o controle de movimento em tempo real (em Pedidos ao Vivo) estiver desativado.
                </p>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase text-slate-600 mb-2">
                  🚦 Controle de Movimento / Prazo em Tempo Real
                </label>
                <select
                  value={form.delivery_time_estimate || ""}
                  onChange={(e) => setForm({ ...form, delivery_time_estimate: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm outline-none"
                >
                  <option value="">Desativado (IA informa prazo mínimo a máximo)</option>
                  <option value="auto">⚡ Automático (estima pela fila de pedidos)</option>
                  <option value="20 a 40 min">🟢 Tranquilo — 20 a 40 min</option>
                  <option value="40 a 60 min">🟡 Moderado — 40 a 60 min</option>
                  <option value="60 a 90 min">🟠 Movimento Alto — 60 a 90 min</option>
                  <option value="90 a 120 min">🔴 Pico / Lotado — 90 a 120 min</option>
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  O balconista também pode trocar isso em 1 clique na aba Pedidos ao Vivo durante a noite.
                </p>
              </div>
            </div>

            {form.delivery_fee_mode === "fixed" && (
              <div className="max-w-sm">
                <label className="block text-xs font-bold uppercase text-slate-600 mb-2">
                  Valor da Taxa Fixa de Entrega
                </label>
                <input
                  type="text"
                  placeholder="Ex: R$ 6,00"
                  value={form.delivery_fee_fixed || ""}
                  onChange={(e) => setForm({ ...form, delivery_fee_fixed: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm outline-none"
                />
              </div>
            )}

            {form.delivery_fee_mode === "neighborhood" && (
              <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase text-slate-600">
                    Bairros Atendidos e Taxa de Entrega
                  </span>
                  <button
                    type="button"
                    onClick={addDeliveryZone}
                    className="text-xs bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> Adicionar Bairro
                  </button>
                </div>

                {(form.delivery_zones || []).length === 0 ? (
                  <p className="text-xs text-slate-400">
                    Nenhum bairro cadastrado ainda. Clique em "Adicionar Bairro" para definir os valores (ex: Centro — R$ 5,00).
                  </p>
                ) : (
                  <div className="space-y-2">
                    {(form.delivery_zones || []).map((zone, zIdx) => (
                      <div key={zIdx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          placeholder="Nome do bairro (ex: Centro)"
                          value={zone.name}
                          onChange={(e) => updateDeliveryZone(zIdx, "name", e.target.value)}
                          className="sm:col-span-7 px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                        />
                        <input
                          type="text"
                          placeholder="Taxa (ex: R$ 5,00 ou Grátis)"
                          value={zone.fee}
                          onChange={(e) => updateDeliveryZone(zIdx, "fee", e.target.value)}
                          className="sm:col-span-4 px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => removeDeliveryZone(zIdx)}
                          title="Remover bairro"
                          className="sm:col-span-1 text-slate-400 hover:text-rose-600 flex items-center justify-center py-1 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Cupons de Desconto (Opcional — Delivery e Varejo) */}
      {!isBookingMode && (
      <div className="p-6 md:p-8 border-b border-slate-200 bg-amber-50/30 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold uppercase text-slate-700 flex items-center gap-2">
              <Tag className="w-4 h-4 text-amber-600" /> Cupons de Desconto (Opcional)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Ótimo para colocar na sacola do iFood (ex: ZAP10) e trazer clientes pro seu WhatsApp/site sem taxa!
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(form.coupons || []).length === 0 && (
              <button
                type="button"
                onClick={() =>
                  addCoupon({ code: "ZAP10", discount_type: "percent", value: "10", min_order: "30", is_active: true })
                }
                className="text-xs bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 px-3 py-1.5 rounded-lg font-bold cursor-pointer transition"
              >
                ⚡ Modelo ZAP10 (10% OFF)
              </button>
            )}
            <button
              type="button"
              onClick={() => addCoupon()}
              className="text-xs bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Novo Cupom
            </button>
          </div>
        </div>

        {(form.coupons || []).length === 0 ? (
          <p className="text-xs text-slate-400">
            Nenhum cupom cadastrado. Se não cadastrar nenhum, o campo de cupom nem aparece na vitrine.
          </p>
        ) : (
          <div className="space-y-2.5">
            {(form.coupons || []).map((cp, cIdx) => (
              <div
                key={cIdx}
                className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center bg-white p-3 rounded-xl border border-slate-200"
              >
                <input
                  type="text"
                  placeholder="Código (ex: ZAP10)"
                  value={cp.code}
                  onChange={(e) => updateCoupon(cIdx, "code", e.target.value.toUpperCase())}
                  className="md:col-span-3 px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold uppercase outline-none"
                />
                <select
                  value={cp.discount_type || "percent"}
                  onChange={(e) => updateCoupon(cIdx, "discount_type", e.target.value)}
                  className="md:col-span-2 px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white outline-none"
                >
                  <option value="percent">% Desconto</option>
                  <option value="fixed">R$ Fixo</option>
                </select>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={cp.discount_type === "fixed" ? "Valor (R$)" : "Valor (%)"}
                  value={cp.value}
                  onChange={(e) => updateCoupon(cIdx, "value", e.target.value)}
                  className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none"
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="Mínimo (R$)"
                  value={cp.min_order}
                  onChange={(e) => updateCoupon(cIdx, "min_order", e.target.value)}
                  className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none"
                />
                <button
                  type="button"
                  onClick={() => updateCoupon(cIdx, "is_active", cp.is_active === false)}
                  className={`md:col-span-2 px-2.5 py-2 rounded-lg text-[11px] font-bold border cursor-pointer transition ${
                    cp.is_active === false
                      ? "bg-slate-100 text-slate-500 border-slate-300"
                      : "bg-emerald-50 text-emerald-700 border-emerald-200"
                  }`}
                >
                  {cp.is_active === false ? "Pausado" : "Ativo"}
                </button>
                <button
                  type="button"
                  onClick={() => removeCoupon(cIdx)}
                  title="Remover cupom"
                  className="md:col-span-1 text-slate-400 hover:text-rose-600 flex items-center justify-center py-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      {/* Promoções & Combos em Destaque (Opcional — aparece em destaque no site e a IA recomenda!) */}
      <div className="p-6 md:p-8 border-b border-slate-200 bg-orange-50/40 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold uppercase text-slate-700 flex items-center gap-2">
              <Flame className="w-4 h-4 text-orange-600" /> Promoções & Combos em Destaque (Opcional)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Aparece em destaque no topo do cardápio e a IA sugere automaticamente quando o cliente pede indicação!
            </p>
          </div>
          <div className="flex items-center gap-2">
            {(form.promotions || []).length === 0 && (
              <button
                type="button"
                onClick={() =>
                  addPromotion({
                    badge: "Combo da Semana",
                    title: "Combo 2 Espetos Completos + 2 Refris",
                    description: "Escolha seus sabores favoritos de espeto completo com arroz, farofa, vinagrete e mandioca.",
                    original_price: "R$ 80,00",
                    price: "R$ 69,90",
                    image_url: "",
                    is_active: true,
                  })
                }
                className="text-xs bg-orange-100 hover:bg-orange-200 text-orange-900 border border-orange-300 px-3 py-1.5 rounded-lg font-bold cursor-pointer transition"
              >
                ⚡ Modelo Combo da Semana
              </button>
            )}
            <button
              type="button"
              onClick={() => addPromotion()}
              className="text-xs bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Nova Promoção
            </button>
          </div>
        </div>

        {(form.promotions || []).length === 0 ? (
          <p className="text-xs text-slate-400">
            Nenhuma promoção ativa. Se não cadastrar nenhuma, o bloco de promoções nem aparece no site.
          </p>
        ) : (
          <div className="space-y-3">
            {(form.promotions || []).map((promo, pIdx) => (
              <div
                key={pIdx}
                className="p-4 bg-white rounded-xl border border-orange-200/80 space-y-3 shadow-2xs"
              >
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    placeholder="Etiqueta (ex: Combo da Semana)"
                    value={promo.badge}
                    onChange={(e) => updatePromotion(pIdx, "badge", e.target.value)}
                    className="md:col-span-3 px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Título da promoção (ex: Combo Família)"
                    value={promo.title}
                    onChange={(e) => updatePromotion(pIdx, "title", e.target.value)}
                    className="md:col-span-5 px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold outline-none"
                  />
                  <input
                    type="text"
                    placeholder="De (ex: R$ 80,00)"
                    value={promo.original_price || ""}
                    onChange={(e) => updatePromotion(pIdx, "original_price", e.target.value)}
                    className="md:col-span-2 px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Por (ex: R$ 69,90)"
                    value={promo.price || ""}
                    onChange={(e) => updatePromotion(pIdx, "price", e.target.value)}
                    className="md:col-span-2 px-3 py-2 rounded-lg border border-orange-300 bg-orange-50/40 text-xs font-bold outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                  <input
                    type="text"
                    placeholder="Descrição do que vem na promoção / combo"
                    value={promo.description || ""}
                    onChange={(e) => updatePromotion(pIdx, "description", e.target.value)}
                    className="md:col-span-8 px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                  />
                  <div className="md:col-span-4 flex gap-2 min-w-0">
                    <input
                      type="text"
                      placeholder="URL da foto (opcional)"
                      value={promo.image_url || ""}
                      onChange={(e) => updatePromotion(pIdx, "image_url", e.target.value)}
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none"
                    />
                    <label
                      className="shrink-0 px-3 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-semibold cursor-pointer flex items-center"
                      title="Enviar foto da promoção"
                    >
                      <Camera className="w-4 h-4 text-blue-600" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handlePromotionUpload(e, pIdx)}
                      />
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => removePromotion(pIdx)}
                    className="text-xs font-semibold px-3 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Excluir
                  </button>
                  <button
                    type="button"
                    onClick={() => updatePromotion(pIdx, "is_active", promo.is_active === false)}
                    className={`text-xs font-bold px-3 py-1 rounded-lg border transition cursor-pointer ${
                      promo.is_active === false
                        ? "bg-slate-100 text-slate-500 border-slate-300"
                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                    }`}
                  >
                    {promo.is_active === false ? "⏸️ Promoção Pausada" : "🔥 Promoção Ativa"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Equipe / Profissionais (Opcional — aparece no Site, na IA e no Modo TV) */}
      <div className="p-6 md:p-8 border-b border-slate-200 bg-cyan-50/30 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold uppercase text-slate-700 flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-600" /> Nossa Equipe / Especialistas (Opcional — Site, IA e Modo TV)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Cadastre médicos, dentistas, barbeiros ou atendentes com foto, especialidade, dias de atendimento e breve relato.
            </p>
          </div>
          <button
            type="button"
            onClick={() => addTeamMember()}
            className="text-xs bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Adicionar Profissional
          </button>
        </div>

        {(form.team_members || []).length === 0 ? (
          <p className="text-xs text-slate-400">
            Nenhum profissional cadastrado. Se não preencher, esta seção não aparece no site.
          </p>
        ) : (
          <div className="space-y-3">
            {(form.team_members || []).map((member, mIdx) => (
              <div key={mIdx} className="p-4 bg-white rounded-xl border border-cyan-200/80 space-y-3 shadow-2xs">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                  <input
                    type="text"
                    placeholder="Nome (ex: Dr. Rafael Mendes)"
                    value={member.name || ""}
                    onChange={(e) => updateTeamMember(mIdx, "name", e.target.value)}
                    className="md:col-span-4 px-3 py-2 rounded-lg border border-slate-300 text-xs font-bold outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Especialidade (ex: Cardiologia)"
                    value={member.specialty || ""}
                    onChange={(e) => updateTeamMember(mIdx, "specialty", e.target.value)}
                    className="md:col-span-4 px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none"
                  />
                  <input
                    type="text"
                    placeholder="CRM / CRO / CRP (opcional)"
                    value={member.registration || ""}
                    onChange={(e) => updateTeamMember(mIdx, "registration", e.target.value)}
                    className="md:col-span-3 px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => removeTeamMember(mIdx)}
                    title="Remover profissional"
                    className="md:col-span-1 text-slate-400 hover:text-rose-600 flex items-center justify-center py-1 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    placeholder="Dias e horários que atende (ex: Ter e Qui • 08h às 17h)"
                    value={member.schedule_note || ""}
                    onChange={(e) => updateTeamMember(mIdx, "schedule_note", e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none"
                  />
                  <div className="flex items-center gap-2">
                    <label className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0">
                      <Camera className="w-3.5 h-3.5" /> Foto
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleTeamPhotoUpload(e, mIdx)}
                      />
                    </label>
                    <input
                      type="text"
                      placeholder="URL da foto (ou use o botão Foto)"
                      value={member.photo_url || ""}
                      onChange={(e) => updateTeamMember(mIdx, "photo_url", e.target.value)}
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none"
                    />
                  </div>
                </div>

                <textarea
                  rows="2"
                  placeholder="Breve relato / experiência do profissional (aparece no site e na TV da sala de espera)"
                  value={member.bio || ""}
                  onChange={(e) => updateTeamMember(mIdx, "bio", e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none resize-none"
                />
              </div>
            ))}
          </div>
        )}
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
        <div className="mb-6">
          <label className="block text-xs font-bold uppercase text-slate-600 mb-2">
            Nota / Legenda do Cardápio (Opcional — aparece acima dos itens se preenchida)
          </label>
          <textarea
            rows="2"
            placeholder="Ex: Simples: acompanha mandioca e farofa • Completo: acompanha arroz, farofa, vinagrete e mandioca"
            value={form.menu_note || ""}
            onChange={(e) => setForm({ ...form, menu_note: e.target.value })}
            className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h3 className="text-sm font-bold uppercase text-slate-700">
            Itens da Vitrine ({form.services.filter((s) => (s.title || "").trim() !== "").length})
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              placeholder="Categoria da foto (opcional)"
              value={importCategoryHint}
              onChange={(e) => setImportCategoryHint(e.target.value)}
              className="px-3 py-1.5 rounded-lg border border-purple-200 bg-white text-xs outline-none w-44"
              title="Se a foto for só de uma seção (ex: Caldos ou Bebidas), você pode digitar aqui"
            />
            <label
              className={`text-xs px-3 py-1.5 rounded-lg font-bold flex items-center gap-1.5 shadow-xs transition ${
                importingMenu
                  ? "bg-purple-300 text-white cursor-wait"
                  : "bg-purple-600 hover:bg-purple-700 text-white cursor-pointer"
              }`}
              title="Envie uma foto ou print do cardápio que a IA cadastra os itens automaticamente"
            >
              {importingMenu ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {importingMenu ? "Lendo cardápio com IA..." : "Importar por Foto (IA)"}
              <input
                type="file"
                accept="image/*"
                disabled={importingMenu}
                className="hidden"
                onChange={handleImportMenuPhoto}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                const defaultCat =
                  selectedAdminCategory !== "Todos" && selectedAdminCategory !== "Sem categoria"
                    ? selectedAdminCategory
                    : "";
                setForm((prev) => ({
                  ...prev,
                  services: [
                    ...prev.services,
                    { title: "", category: defaultCat, price: "", options: [], image_url: "", description: "", is_available: true },
                  ],
                }));
              }}
              className="text-xs bg-slate-900 hover:bg-slate-800 text-white px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Adicionar Item
            </button>
          </div>
        </div>

        {importFeedback.text && (
          <div
            className={`mb-4 p-3 rounded-xl text-xs font-semibold border ${
              importFeedback.type === "ok"
                ? "bg-purple-50 text-purple-900 border-purple-200"
                : "bg-rose-50 text-rose-700 border-rose-200"
            }`}
          >
            {importFeedback.text}
          </div>
        )}

        {/* Filtro por Categoria + Busca rápida no Admin */}
        {(() => {
          const indexed = form.services.map((srv, idx) => ({ srv, idx }));
          const catNames = [...new Set(form.services.map((s) => (s.category || "").trim()).filter(Boolean))];
          const hasUncategorized = form.services.some((s) => !(s.category || "").trim());
          const tabs = [
            { name: "Todos", count: form.services.length },
            ...catNames.map((name) => ({
              name,
              count: form.services.filter((s) => (s.category || "").trim() === name).length,
            })),
            ...(hasUncategorized && catNames.length > 0
              ? [{ name: "Sem categoria", count: form.services.filter((s) => !(s.category || "").trim()).length }]
              : []),
          ];

          const activeTab = tabs.some((t) => t.name === selectedAdminCategory)
            ? selectedAdminCategory
            : "Todos";

          const query = itemSearch.trim().toLowerCase();
          const filtered = indexed.filter(({ srv, idx }) => {
            // Mantém o item visível enquanto o usuário está digitando a categoria dele para nunca perder o foco!
            if (editingCategoryIdx === idx) return true;
            const cat = (srv.category || "").trim();
            const catOk =
              activeTab === "Todos"
                ? true
                : activeTab === "Sem categoria"
                ? !cat
                : cat === activeTab;
            if (!catOk) return false;
            if (!query) return true;
            return (
              (srv.title || "").toLowerCase().includes(query) ||
              (srv.description || "").toLowerCase().includes(query) ||
              cat.toLowerCase().includes(query)
            );
          });

          // Mantém um único array plano com key={idx} estável para o React NUNCA desmontar o input ao digitar a categoria!
          const flatItems = (() => {
            if (activeTab === "Todos" && !query && catNames.length > 0 && editingCategoryIdx === null) {
              const ordered = [];
              for (const name of catNames) {
                const group = filtered.filter(({ srv }) => (srv.category || "").trim() === name);
                group.forEach((entry, gIdx) => {
                  ordered.push({
                    ...entry,
                    headerTitle: gIdx === 0 ? name : null,
                    headerCount: group.length,
                  });
                });
              }
              const uncatGroup = filtered.filter(({ srv }) => !(srv.category || "").trim());
              uncatGroup.forEach((entry, gIdx) => {
                ordered.push({
                  ...entry,
                  headerTitle: gIdx === 0 ? "Sem categoria" : null,
                  headerCount: uncatGroup.length,
                });
              });
              return ordered;
            }
            return filtered.map((entry) => ({ ...entry, headerTitle: null, headerCount: 0 }));
          })();

          return (
            <>
              <datalist id="admin-categories-list">
                {catNames.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
              {(catNames.length > 0 || form.services.length > 5) && (
                <div className="mb-5 space-y-3 bg-white p-3.5 rounded-xl border border-slate-200">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {tabs.map((tab) => {
                      const isActive = activeTab === tab.name;
                      return (
                        <button
                          key={tab.name}
                          type="button"
                          onClick={() => setSelectedAdminCategory(tab.name)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                            isActive
                              ? "bg-blue-600 text-white shadow-xs"
                              : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                          }`}
                        >
                          {tab.name} <span className="opacity-75">({tab.count})</span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Buscar item por nome ou ingrediente..."
                      value={itemSearch}
                      onChange={(e) => setItemSearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs outline-none focus:bg-white focus:border-blue-400"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-4">
                {flatItems.map(({ srv, idx, headerTitle, headerCount }) => {
                  const opts = srv.options || [];
                  return (
                    <div key={idx} className="space-y-3">
                      {headerTitle && (
                        <div className="flex items-center gap-2 pt-2">
                          <span className="w-1.5 h-5 rounded-full bg-blue-600" />
                          <h4 className="text-sm font-extrabold text-slate-800">{headerTitle}</h4>
                          <span className="text-xs font-semibold text-slate-400">
                            ({headerCount} {headerCount === 1 ? "item" : "itens"})
                          </span>
                          <div className="flex-1 h-px bg-slate-200" />
                        </div>
                      )}
                      <div className="p-4 bg-white rounded-xl border border-slate-200 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                  <input
                    type="text"
                    placeholder="Nome (ex: Espeto de Carne)"
                    required
                    value={srv.title}
                    onChange={(e) => updateService(idx, "title", e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                  />
                  <input
                    type="text"
                    list="admin-categories-list"
                    placeholder="Categoria (ex: Espetos)"
                    value={srv.category || ""}
                    onFocus={() => setEditingCategoryIdx(idx)}
                    onBlur={() => setEditingCategoryIdx((curr) => (curr === idx ? null : curr))}
                    onChange={(e) => updateService(idx, "category", e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                  />
                  <input
                    type="text"
                    placeholder={opts.length > 0 ? "Preço base (opcional)" : "Preço (ex: R$ 15,00)"}
                    value={srv.price}
                    onChange={(e) => updateService(idx, "price", e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                  />
                  <div className="flex gap-2 min-w-0">
                    <input
                      type="text"
                      placeholder="URL da foto ou envie ->"
                      value={srv.image_url}
                      onChange={(e) => updateService(idx, "image_url", e.target.value)}
                      className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-300 text-xs outline-none"
                    />
                    <label className="shrink-0 px-3 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs font-semibold cursor-pointer flex items-center" title="Enviar imagem">
                      <Camera className="w-4 h-4 text-blue-600" />
                      <input type="file" accept="image/*" className="hidden" onChange={(e) => handleServiceUpload(e, idx)} />
                    </label>
                  </div>
                </div>
                <input
                  type="text"
                  placeholder="Descrição detalhada do item"
                  value={srv.description}
                  onChange={(e) => updateService(idx, "description", e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm outline-none"
                />

                {/* Variações / Opções (ex: Simples / Completo, P / M / G) */}
                <div className="bg-slate-50 rounded-lg border border-slate-200/80 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-600 flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-blue-600" />
                      Variações / Opções de Preço (Opcional)
                    </span>
                    <div className="flex items-center gap-2">
                      {opts.length === 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            addOption(idx, [
                              { name: "Simples", price: "", description: "Mandioca e farofa" },
                              { name: "Completo", price: "", description: "Arroz, farofa, vinagrete e mandioca" },
                            ])
                          }
                          className="text-[11px] bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 px-2.5 py-1 rounded-md font-semibold cursor-pointer transition"
                        >
                          ⚡ Simples + Completo
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => addOption(idx)}
                        className="text-[11px] bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 px-2.5 py-1 rounded-md font-semibold flex items-center gap-1 cursor-pointer transition"
                      >
                        <Plus className="w-3 h-3" /> Adicionar Variação
                      </button>
                    </div>
                  </div>

                  {opts.length > 0 && (
                    <div className="space-y-2 pt-1">
                      {opts.map((opt, optIdx) => (
                        <div key={optIdx} className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                          <input
                            type="text"
                            placeholder="Opção (ex: Simples, Completo, G)"
                            value={opt.name}
                            onChange={(e) => updateOption(idx, optIdx, "name", e.target.value)}
                            className="md:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs outline-none"
                          />
                          <input
                            type="text"
                            placeholder="Preço (ex: R$ 15,00)"
                            value={opt.price}
                            onChange={(e) => updateOption(idx, optIdx, "price", e.target.value)}
                            className="md:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs outline-none"
                          />
                          <input
                            type="text"
                            placeholder="Acompanhamento / detalhe (opcional)"
                            value={opt.description || ""}
                            onChange={(e) => updateOption(idx, optIdx, "description", e.target.value)}
                            className="md:col-span-5 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => removeOption(idx, optIdx)}
                            title="Remover variação"
                            className="md:col-span-1 text-slate-400 hover:text-rose-600 flex items-center justify-center py-1 cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => duplicateService(idx)}
                      className="text-xs font-semibold px-3 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:text-blue-700 hover:border-blue-200 text-slate-600 flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" /> Duplicar item
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          services: prev.services.filter((_, i) => i !== idx),
                        }))
                      }
                      className="text-xs font-semibold px-3 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Excluir
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => updateService(idx, "is_available", srv.is_available === false)}
                    className={`text-xs font-bold px-3 py-1 rounded-lg border transition cursor-pointer ${
                      srv.is_available === false
                        ? "bg-amber-50 text-amber-800 border-amber-300"
                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                    }`}
                  >
                    {srv.is_available === false ? "⏸️ Pausado (Esgotado)" : "✅ Disponível na Vitrine"}
                  </button>
                </div>
                      </div>
                    </div>
                  );
                })}
                {filtered.length === 0 && (
                  <p className="text-center text-xs text-slate-400 py-6">
                    Nenhum item encontrado com esse filtro.
                  </p>
                )}
              </div>
            </>
          );
        })()}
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
  );
}
