import { useState, useEffect } from "react";
import {
  CalendarDays,
  Clock,
  RefreshCw,
  Plus,
  X,
  MessageCircle,
  CheckCircle2,
  Trash2,
  Tv,
  Stethoscope,
  User,
  Wrench,
} from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "../../services/api";
import { useDialog } from "../ui/DialogProvider";

const STATUS_STYLE = {
  agendado: "bg-amber-100 text-amber-800",
  confirmado: "bg-emerald-100 text-emerald-800",
  em_atendimento: "bg-blue-100 text-blue-800",
  concluido: "bg-slate-200 text-slate-700",
  cancelado: "bg-rose-100 text-rose-700",
};

const STATUS_LABEL = {
  agendado: "Agendado",
  confirmado: "Confirmado",
  em_atendimento: "Em Atendimento",
  concluido: "Concluído",
  cancelado: "Cancelado / Faltou",
};

const WORKSHOP_STATUS_LABEL = {
  agendado: "Agendado",
  confirmado: "No Pátio / Diagnóstico",
  em_atendimento: "Em Manutenção",
  concluido: "Pronto p/ Retirada",
  cancelado: "Cancelado",
};

function todayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatDateBR(iso) {
  if (!iso || !iso.includes("-")) return iso || "";
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

export default function AppointmentsTab({ companies, defaultSlug, role }) {
  const dialog = useDialog();
  const [selectedSlug, setSelectedSlug] = useState(
    defaultSlug ||
      companies.find((c) => c.business_type === "clinic" || c.business_type === "workshop" || c.business_type === "salon")?.slug ||
      companies[0]?.slug ||
      ""
  );
  const [appointments, setAppointments] = useState([]);
  const [companyDetails, setCompanyDetails] = useState(null);
  const [dateFilter, setDateFilter] = useState("upcoming"); // upcoming, today, all
  const [statusFilter, setStatusFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    patient_name: "",
    patient_phone: "",
    service_title: "",
    professional_name: "",
    appointment_date: todayISO(),
    appointment_time: "09:00",
    insurance_plan: "Particular",
    notes: "",
    source: "manual",
  });

  useEffect(() => {
    if (!selectedSlug) {
      const fallback =
        defaultSlug || companies.find((c) => c.business_type === "clinic")?.slug || companies[0]?.slug || "";
      if (fallback) setSelectedSlug(fallback);
    }
  }, [companies, defaultSlug, selectedSlug]);

  async function fetchData() {
    if (!selectedSlug) return;
    const [apptRes, compRes] = await Promise.all([
      fetch(`${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}/appointments`, {
        headers: getAuthHeaders(),
      }),
      fetch(`${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}`),
    ]);
    if (apptRes.ok) setAppointments(await apptRes.json());
    if (compRes.ok) setCompanyDetails(await compRes.json());
  }

  useEffect(() => {
    fetchData();
    const timer = setInterval(fetchData, 10000);
    return () => clearInterval(timer);
  }, [selectedSlug]);

  async function updateStatus(id, status) {
    await fetch(`${API_BASE_URL}/appointments/${id}/status`, {
      method: "PUT",
      headers: getAuthHeaders(),
      body: JSON.stringify({ status }),
    });
    fetchData();
  }

  async function deleteAppointment(appt) {
    const confirmed = await dialog.confirm({
      title: "Excluir agendamento?",
      message: `Deseja excluir o agendamento #${appt.id} de ${appt.patient_name}?`,
      detail: "O horário voltará a ficar disponível na agenda.",
      confirmText: "Excluir agendamento",
      tone: "danger",
    });
    if (!confirmed) return;
    const res = await fetch(`${API_BASE_URL}/appointments/${appt.id}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      fetchData();
      dialog.toast({ title: "Agendamento excluído", message: `Horário #${appt.id} removido com sucesso.`, tone: "success" });
    } else {
      dialog.toast({ title: "Erro ao excluir", message: "Não foi possível remover o agendamento.", tone: "error" });
    }
  }

  async function handleCreateManual(e) {
    e.preventDefault();
    if (!selectedSlug || saving) return;
    setSaving(true);
    try {
      const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}/appointments/manual`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify(form),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        dialog.toast({
          title: "Não foi possível salvar",
          message: data.detail || "Não foi possível salvar o agendamento.",
          tone: "error",
        });
        return;
      }
      setModalOpen(false);
      setForm({
        patient_name: "",
        patient_phone: "",
        service_title: "",
        professional_name: "",
        appointment_date: todayISO(),
        appointment_time: "09:00",
        insurance_plan: "Particular",
        notes: "",
        source: "manual",
      });
      fetchData();
    } finally {
      setSaving(false);
    }
  }

  const today = todayISO();
  const todayCount = appointments.filter((a) => a.appointment_date === today && a.status !== "cancelado").length;
  const upcomingCount = appointments.filter(
    (a) => a.appointment_date >= today && a.status !== "cancelado" && a.status !== "concluido"
  ).length;
  const confirmedCount = appointments.filter(
    (a) => a.appointment_date >= today && a.status === "confirmado"
  ).length;

  const filtered = appointments.filter((a) => {
    if (dateFilter === "today" && a.appointment_date !== today) return false;
    if (dateFilter === "upcoming" && a.appointment_date < today) return false;
    if (statusFilter !== "all" && a.status !== statusFilter) return false;
    return true;
  });

  const companyName = companyDetails?.name || companies.find((c) => c.slug === selectedSlug)?.name || selectedSlug;
  const isWorkshop =
    (companyDetails?.business_type || companies.find((c) => c.slug === selectedSlug)?.business_type) === "workshop";
  const activeStatusLabels = isWorkshop ? WORKSHOP_STATUS_LABEL : STATUS_LABEL;
  const servicesList = Array.isArray(companyDetails?.services) ? companyDetails.services : [];
  const teamList = Array.isArray(companyDetails?.team_members)
    ? companyDetails.team_members.filter((m) => m.name && m.is_active !== false)
    : [];
  const insuranceOptions = (companyDetails?.insurance_plans || "Particular")
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  return (
    <div className="space-y-6">
      {/* Resumo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <CalendarDays className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-slate-400">Agendados Hoje</p>
            <p className="text-2xl font-extrabold text-slate-900">{todayCount}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-slate-400">Confirmados</p>
            <p className="text-2xl font-extrabold text-emerald-700">{confirmedCount}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-slate-400">Próximos em Aberto</p>
            <p className="text-2xl font-extrabold text-amber-700">{upcomingCount}</p>
          </div>
        </div>
      </div>

      {/* Barra de controles */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            {isWorkshop ? (
              <>
                <Wrench className="w-5 h-5 text-amber-600" /> Agenda & Ordens de Serviço
              </>
            ) : (
              <>
                <Stethoscope className="w-5 h-5 text-blue-600" /> Agenda & Consultas
              </>
            )}
          </h2>
          <p className="text-xs text-slate-500">
            Agendamentos do site e da IA no WhatsApp aparecem aqui em tempo real com bloqueio de horário duplo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {role === "admin" && companies.length > 0 && (
            <select
              value={selectedSlug}
              onChange={(e) => setSelectedSlug(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
            >
              {companies.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.business_type === "clinic" ? "🏥 " : c.business_type === "workshop" ? "🔧 " : c.business_type === "salon" ? "✂️ " : ""}
                  {c.name}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold flex items-center gap-1.5 shadow cursor-pointer"
          >
            <Plus className="w-4 h-4" /> Novo Agendamento
          </button>

          {selectedSlug && (
            <a
              href={`/tv/${encodeURIComponent(selectedSlug)}`}
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
              title="Abre o painel em tela cheia para a TV da sala de espera"
            >
              <Tv className="w-4 h-4 text-emerald-400" /> Modo TV Sala de Espera
            </a>
          )}

          <button
            type="button"
            onClick={fetchData}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            title="Atualizar agenda"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Filtros rápidos */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {[
            { id: "today", label: `Hoje (${todayCount})` },
            { id: "upcoming", label: "Próximos" },
            { id: "all", label: `Todos (${appointments.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDateFilter(tab.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold border transition cursor-pointer ${
                dateFilter === tab.id
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 outline-none"
        >
          <option value="all">Todos os status</option>
          <option value="agendado">{activeStatusLabels.agendado}</option>
          <option value="confirmado">{activeStatusLabels.confirmado}</option>
          <option value="em_atendimento">{activeStatusLabels.em_atendimento}</option>
          <option value="concluido">{activeStatusLabels.concluido}</option>
          <option value="cancelado">{activeStatusLabels.cancelado}</option>
        </select>
      </div>

      {/* Lista de Agendamentos */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 text-sm">
          Nenhum agendamento encontrado neste filtro.
        </div>
      ) : (
        <div className="grid gap-3">
          {filtered.map((a) => {
            const cleanPhone = (a.patient_phone || "").replace(/\D/g, "");
            const waPhone = cleanPhone.startsWith("55") ? cleanPhone : cleanPhone ? `55${cleanPhone}` : "";
            const reminderMsg = isWorkshop
              ? a.status === "concluido"
                ? `Olá ${a.patient_name}! Aqui é da ${companyName}. Ótima notícia: o serviço de *${a.service_title}* no seu veículo (*${a.insurance_plan || "veículo"}*) já está *PRONTO PARA RETIRADA*! 🚗✅`
                : `Olá ${a.patient_name}! Aqui é da ${companyName}. Confirmando seu agendamento de *${a.service_title}* (${a.insurance_plan || "veículo"}) para o dia *${formatDateBR(a.appointment_date)} às ${a.appointment_time}*. Tudo certo? 🔧`
              : `Olá ${a.patient_name}! Aqui é da ${companyName}. Lembrando do seu agendamento de *${a.service_title}*${a.professional_name ? ` com ${a.professional_name}` : ""} no dia *${formatDateBR(a.appointment_date)} às ${a.appointment_time}*. Podemos confirmar sua presença? 😊`;
            return (
              <div
                key={a.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-xs font-black">
                      📅 {formatDateBR(a.appointment_date)} • {a.appointment_time}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full uppercase ${
                        STATUS_STYLE[a.status] || "bg-slate-100"
                      }`}
                    >
                      {activeStatusLabels[a.status] || a.status}
                    </span>
                    {a.source === "whatsapp" && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        📱 WhatsApp IA
                      </span>
                    )}
                    <span className="text-xs text-slate-400 font-semibold">
                      {isWorkshop ? `OS #${a.id}` : `#${a.id}`}
                    </span>
                  </div>

                  <p className="text-sm font-extrabold text-slate-900">
                    {a.patient_name}
                    {a.patient_phone ? ` (${a.patient_phone})` : ""}
                  </p>
                  <p className="text-xs sm:text-sm font-semibold text-slate-700">
                    {isWorkshop ? "🔧 " : "🩺 "}
                    {a.service_title}
                    {a.professional_name ? ` • ${a.professional_name}` : ""} •{" "}
                    <span className="text-blue-700">
                      {isWorkshop ? `🚗 ${a.insurance_plan || "Veículo não informado"}` : a.insurance_plan || "Particular"}
                    </span>
                  </p>
                  {a.notes && <p className="text-xs text-slate-500 italic">📝 {a.notes}</p>}
                  {a.attachment_url && (
                    <a
                      href={a.attachment_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 text-[11px] font-bold mt-1"
                    >
                      {isWorkshop ? "🔧 Ver Foto do Painel / Problema" : "📄 Ver Foto da Guia / Pedido Médico"}
                    </a>
                  )}
                </div>

                <div className="flex flex-wrap md:flex-col gap-2 shrink-0">
                  {waPhone && (
                    <a
                      href={`https://wa.me/${waPhone}?text=${encodeURIComponent(reminderMsg)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle className="w-4 h-4" />{" "}
                      {isWorkshop && a.status === "concluido"
                        ? "Avisar Carro Pronto no Zap"
                        : "Enviar Lembrete WhatsApp"}
                    </a>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateStatus(a.id, "confirmado")}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold cursor-pointer"
                    >
                      {isWorkshop ? "No Pátio" : "Confirmar"}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStatus(a.id, "em_atendimento")}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold cursor-pointer"
                    >
                      {isWorkshop ? "Manutenção" : "Atendendo"}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStatus(a.id, "concluido")}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 text-xs font-semibold cursor-pointer"
                    >
                      {isWorkshop ? "Pronto!" : "Concluir"}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStatus(a.id, "cancelado")}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteAppointment(a)}
                      className="px-2 py-1.5 rounded-lg bg-slate-100 text-slate-500 hover:bg-rose-600 hover:text-white text-xs font-semibold cursor-pointer"
                      title="Excluir agendamento"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Novo Agendamento Manual */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Novo Agendamento Manual</h3>
                <p className="text-xs text-slate-500">Bloqueia automaticamente o horário no site e na IA.</p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateManual} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {isWorkshop ? "Nome do Cliente *" : "Nome do Paciente *"}
                  </label>
                  <input
                    required
                    value={form.patient_name}
                    onChange={(e) => setForm({ ...form, patient_name: e.target.value })}
                    placeholder={isWorkshop ? "Ex: João Silva" : "Ex: Maria Oliveira"}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">WhatsApp</label>
                  <input
                    value={form.patient_phone}
                    onChange={(e) => setForm({ ...form, patient_phone: e.target.value })}
                    placeholder="(65) 99999-0000"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Consulta / Exame *</label>
                  {servicesList.length > 0 ? (
                    <select
                      required
                      value={form.service_title}
                      onChange={(e) => setForm({ ...form, service_title: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                    >
                      <option value="">Selecione...</option>
                      {servicesList.map((s) => (
                        <option key={s.id} value={s.title}>
                          {s.title}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      required
                      value={form.service_title}
                      onChange={(e) => setForm({ ...form, service_title: e.target.value })}
                      placeholder="Ex: Consulta Clínico Geral"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                    />
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Profissional (opcional)</label>
                  {teamList.length > 0 ? (
                    <select
                      value={form.professional_name}
                      onChange={(e) => setForm({ ...form, professional_name: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                    >
                      <option value="">Qualquer profissional disponível</option>
                      {teamList.map((m, idx) => (
                        <option key={idx} value={m.name}>
                          {m.name} {m.specialty ? `(${m.specialty})` : ""}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      value={form.professional_name}
                      onChange={(e) => setForm({ ...form, professional_name: e.target.value })}
                      placeholder="Ex: Dr. Carlos"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                    />
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Data *</label>
                  <input
                    type="date"
                    required
                    value={form.appointment_date}
                    onChange={(e) => setForm({ ...form, appointment_date: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Horário *</label>
                  <input
                    type="time"
                    required
                    value={form.appointment_time}
                    onChange={(e) => setForm({ ...form, appointment_time: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {isWorkshop ? "Veículo (Modelo / Placa)" : "Particular / Convênio"}
                  </label>
                  {isWorkshop ? (
                    <input
                      value={form.insurance_plan === "Particular" ? "" : form.insurance_plan}
                      onChange={(e) => setForm({ ...form, insurance_plan: e.target.value })}
                      placeholder="Ex: Hilux 2021 • ABC-1D23"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                    />
                  ) : (
                    <select
                      value={form.insurance_plan}
                      onChange={(e) => setForm({ ...form, insurance_plan: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                    >
                      {insuranceOptions.map((plan) => (
                        <option key={plan} value={plan}>
                          {plan}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Observações (opcional)</label>
                <textarea
                  rows={2}
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Ex: 1ª consulta, jejum de 8h avisado, retorno..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow cursor-pointer disabled:opacity-60"
                >
                  {saving ? "Salvando..." : "📅 Confirmar Agendamento"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
