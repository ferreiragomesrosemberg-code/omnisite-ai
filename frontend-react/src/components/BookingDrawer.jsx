import { useState, useEffect } from "react";
import { CalendarDays, X, Clock, CheckCircle2, MessageCircle, Stethoscope, User, Camera, FileText, Loader2, Wrench } from "lucide-react";
import { API_BASE_URL } from "../services/api";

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

export default function BookingDrawer({
  isOpen,
  onClose,
  slug,
  companyName,
  phone,
  businessType = "clinic",
  initialServiceTitle = "",
  initialProfessional = "",
  services = [],
  teamMembers = [],
  insurancePlans = "",
  themeBg,
  themeBgStyle = {},
}) {
  const isWorkshop = businessType === "workshop";
  const isSalon = businessType === "salon";
  const [serviceTitle, setServiceTitle] = useState(initialServiceTitle);
  const [professionalName, setProfessionalName] = useState(initialProfessional);
  const [dateStr, setDateStr] = useState(todayISO());
  const [slotsData, setSlotsData] = useState({ available_slots: [], closed_day: false, schedule_reason: "", loading: false });
  const [selectedTime, setSelectedTime] = useState("");
  const [patientName, setPatientName] = useState("");
  const [patientPhone, setPatientPhone] = useState("");
  const [insurancePlan, setInsurancePlan] = useState(isWorkshop ? "" : isSalon ? "Atendimento Normal" : "Particular");
  const [notes, setNotes] = useState("");
  const [attachmentUrl, setAttachmentUrl] = useState("");
  const [readingPhoto, setReadingPhoto] = useState(false);
  const [examPhotoResult, setExamPhotoResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [confirmedAppt, setConfirmedAppt] = useState(null);

  const activeTeam = (teamMembers || []).filter((m) => m && m.name && m.is_active !== false);
  const planOptions = (insurancePlans || "Particular")
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (planOptions.length === 0) planOptions.push("Particular");

  const selectedMember = activeTeam.find((m) => m.name === professionalName) || null;
  const serviceSelectOptions = (() => {
    const opts = [];
    const seen = new Set();
    const pushOpt = (value, label) => {
      const key = String(value || "").trim().toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      opts.push({ value, label: label || value });
    };
    if (initialServiceTitle) {
      pushOpt(initialServiceTitle, initialServiceTitle);
    }
    if (serviceTitle) {
      pushOpt(serviceTitle, serviceTitle);
    }
    if (isWorkshop) {
      pushOpt("Avaliação / Diagnóstico Técnico (foto anexa)", "🔧 Avaliação / Diagnóstico Técnico (foto anexa)");
    } else if (!isSalon) {
      pushOpt("Exames conforme pedido médico (guia anexa)", "📄 Exames conforme pedido médico (guia anexa)");
    }
    if (selectedMember && selectedMember.specialty) {
      const consultTitle =
        isWorkshop || isSalon
          ? `Atendimento — ${selectedMember.specialty}`
          : `Consulta — ${selectedMember.specialty}`;
      pushOpt(consultTitle, consultTitle);
    }
    for (const s of services || []) {
      if (s.is_available === false) continue;
      if (Array.isArray(s.options) && s.options.length > 0) {
        for (const o of s.options) {
          if (!o?.name) continue;
          const fullTitle = `${s.title} (${o.name})`;
          pushOpt(fullTitle, `${fullTitle}${o.price ? ` — ${o.price}` : ""}`);
        }
      } else {
        pushOpt(s.title, `${s.title}${s.price ? ` — ${s.price}` : ""}`);
      }
    }
    if (!isWorkshop && !isSalon) {
      for (const m of activeTeam) {
        if (m.specialty) {
          const consultTitle = `Consulta — ${m.specialty}`;
          pushOpt(consultTitle, consultTitle);
        }
      }
    }
    return opts;
  })();

  useEffect(() => {
    if (isOpen) {
      const prof = initialProfessional || "";
      setProfessionalName(prof);
      if (initialServiceTitle) {
        setServiceTitle(initialServiceTitle);
      } else if (prof) {
        const foundProf = activeTeam.find((m) => m.name === prof);
        setServiceTitle(
          foundProf?.specialty
            ? isWorkshop || isSalon
              ? `Atendimento — ${foundProf.specialty}`
              : `Consulta — ${foundProf.specialty}`
            : ""
        );
      } else {
        setServiceTitle("");
      }
      setInsurancePlan(isWorkshop ? "" : planOptions[0] || "Particular");
      setConfirmedAppt(null);
      setErrorMsg("");
      setAttachmentUrl("");
      setExamPhotoResult(null);
    }
  }, [isOpen, initialServiceTitle, initialProfessional, isWorkshop]);

  async function handleReadExamPhoto(e) {
    const file = e.target.files?.[0];
    if (!file || !slug) return;
    e.target.value = "";
    setReadingPhoto(true);
    setErrorMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(slug)}/appointments/read-exam-photo`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(
          data.detail ||
            (isWorkshop
              ? "Não foi possível analisar a foto enviada."
              : "Não foi possível ler a foto do pedido médico.")
        );
        return;
      }
      setExamPhotoResult(data);
      if (data.attachment_url) setAttachmentUrl(data.attachment_url);
      if (data.matched_service) setServiceTitle(data.matched_service);
      const examsList = Array.isArray(data.exams) ? data.exams.filter(Boolean) : [];
      if (examsList.length > 0) {
        const prefix = isWorkshop ? "🔧 Foto analisada:" : "📄 Guia médica:";
        const autoNote = `${prefix} ${examsList.join(", ")}`;
        setNotes((prev) => (prev && !prev.includes(prefix) ? `${autoNote} | ${prev}` : autoNote));
      }
    } catch {
      setErrorMsg(isWorkshop ? "Erro de conexão ao enviar a foto." : "Erro de conexão ao enviar a foto da guia.");
    } finally {
      setReadingPhoto(false);
    }
  }

  useEffect(() => {
    if (!isOpen || !slug || !dateStr) return;
    setSlotsData((prev) => ({ ...prev, loading: true }));
    setSelectedTime("");
    const params = new URLSearchParams({ date: dateStr });
    if (professionalName) params.set("professional", professionalName);

    fetch(`${API_BASE_URL}/companies/${encodeURIComponent(slug)}/appointments/slots?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setSlotsData({
            available_slots: Array.isArray(data.available_slots) ? data.available_slots : [],
            closed_day: Boolean(data.closed_day),
            schedule_reason: data.schedule_reason || "",
            loading: false,
          });
        } else {
          setSlotsData({ available_slots: [], closed_day: false, schedule_reason: "", loading: false });
        }
      })
      .catch(() => setSlotsData({ available_slots: [], closed_day: false, schedule_reason: "", loading: false }));
  }, [isOpen, slug, dateStr, professionalName]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!selectedTime) {
      setErrorMsg("Escolha um horário livre acima para continuar.");
      return;
    }
    const cleanPhoneDigits = patientPhone.replace(/\D/g, "");
    if (cleanPhoneDigits.length < 10) {
      setErrorMsg("Informe um número de WhatsApp/telefone válido com DDD (mínimo 10 dígitos) para confirmação.");
      return;
    }
    setSubmitting(true);
    setErrorMsg("");
    try {
      const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(slug)}/appointments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_name: patientName.trim(),
          patient_phone: patientPhone.replace(/\D/g, ""),
          service_title: serviceTitle || "Consulta",
          professional_name: professionalName,
          appointment_date: dateStr,
          appointment_time: selectedTime,
          insurance_plan: insurancePlan,
          notes: notes.trim(),
          attachment_url: attachmentUrl,
          source: "web",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.detail || "Não foi possível agendar neste horário.");
        return;
      }
      setConfirmedAppt(data);
    } catch {
      setErrorMsg("Erro de conexão. Tente novamente.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!isOpen) return null;

  const cleanStorePhone = (phone || "").replace(/\D/g, "");
  const storeWaNumber = cleanStorePhone
    ? cleanStorePhone.startsWith("55")
      ? cleanStorePhone
      : `55${cleanStorePhone}`
    : "";

  return (
    <div className="fixed inset-0 z-[60] flex justify-end bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col justify-between">
        <div style={themeBgStyle} className={`${themeBg} text-white p-5 flex items-center justify-between`}>
          <div className="flex items-center gap-2 font-bold">
            {isWorkshop ? <Wrench className="w-5 h-5" /> : <CalendarDays className="w-5 h-5" />}
            <span>{isWorkshop ? "Agendar Serviço / Revisão" : "Agendar Horário"}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-white/80 hover:text-white cursor-pointer"
            aria-label="Fechar agendamento"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {confirmedAppt ? (
            <div className="space-y-4 py-4">
              <div className="p-5 rounded-2xl bg-emerald-50 border border-emerald-200 text-center space-y-2">
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto" />
                <h3 className="text-lg font-extrabold text-emerald-900">Agendamento Confirmado!</h3>
                <p className="text-xs font-bold text-emerald-700">
                  {isWorkshop ? `OS / Protocolo #${confirmedAppt.id}` : `Protocolo #${confirmedAppt.id}`}
                </p>
                <div className="text-xs text-slate-700 bg-white rounded-xl p-3 border border-emerald-200/80 text-left space-y-1">
                  <p>
                    <strong>{isWorkshop || isSalon ? "Cliente:" : "Paciente:"}</strong> {confirmedAppt.patient_name}
                  </p>
                  <p>
                    <strong>Serviço:</strong> {confirmedAppt.service_title}
                  </p>
                  {confirmedAppt.professional_name && (
                    <p>
                      <strong>{isWorkshop ? "Técnico:" : "Profissional:"}</strong> {confirmedAppt.professional_name}
                    </p>
                  )}
                  <p>
                    <strong>Data e Hora:</strong> {formatDateBR(confirmedAppt.appointment_date)} às{" "}
                    {confirmedAppt.appointment_time}
                  </p>
                  <p>
                    <strong>{isWorkshop ? "Veículo:" : "Convênio:"}</strong> {confirmedAppt.insurance_plan}
                  </p>
                </div>
              </div>

              {storeWaNumber && (
                <a
                  href={`https://wa.me/${storeWaNumber}?text=${encodeURIComponent(
                    isWorkshop
                      ? `Olá ${companyName}! Acabei de agendar pelo site (#${confirmedAppt.id}):\n🔧 ${confirmedAppt.service_title}${confirmedAppt.professional_name ? `\n👨‍🔧 ${confirmedAppt.professional_name}` : ""}\n📅 ${formatDateBR(confirmedAppt.appointment_date)} às ${confirmedAppt.appointment_time}\n🚗 Veículo: ${confirmedAppt.insurance_plan}\n👤 ${confirmedAppt.patient_name}`
                      : `Olá ${companyName}! Acabei de agendar pelo site (#${confirmedAppt.id}):\n🩺 ${confirmedAppt.service_title}${confirmedAppt.professional_name ? `\n👨‍⚕️ ${confirmedAppt.professional_name}` : ""}\n📅 ${formatDateBR(confirmedAppt.appointment_date)} às ${confirmedAppt.appointment_time}\n👤 ${confirmedAppt.patient_name} (${confirmedAppt.insurance_plan})`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 shadow"
                >
                  <MessageCircle className="w-4 h-4" /> Enviar Confirmação no WhatsApp
                </a>
              )}

              <button
                type="button"
                onClick={onClose}
                className="w-full py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Voltar para a Página
              </button>
            </div>
          ) : (
            <form id="booking-form" onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                  {errorMsg}
                </div>
              )}

              {/* Leitor de Foto com IA (Guia Médica na Clínica | Painel / Problema na Oficina — oculto em Barbearia/Salão!) */}
              {!isSalon && (
              <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-extrabold text-blue-950 flex items-center gap-1.5">
                      {isWorkshop ? (
                        <>
                          <Wrench className="w-3.5 h-3.5 text-blue-600" /> Acendeu luz no painel ou quer mostrar o problema?
                        </>
                      ) : (
                        <>
                          <FileText className="w-3.5 h-3.5 text-blue-600" /> Tem pedido médico ou guia do SUS?
                        </>
                      )}
                    </p>
                    <p className="text-[11px] text-blue-800/90 leading-snug mt-0.5">
                      {isWorkshop
                        ? "Envie uma foto do painel, peça ou vazamento que nossa IA identifica e já deixa anexada para o mecânico!"
                        : "Não sabe o nome dos exames? Envie a foto da receita que nossa IA lê e anexa para a recepção!"}
                    </p>
                  </div>
                </div>
                <label
                  className={`w-full py-2 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition ${
                    readingPhoto
                      ? "bg-blue-300 text-white cursor-wait"
                      : "bg-blue-600 hover:bg-blue-700 text-white cursor-pointer shadow-xs"
                  }`}
                >
                  {readingPhoto ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />{" "}
                      {isWorkshop ? "Analisando foto com IA..." : "Lendo pedido médico com IA..."}
                    </>
                  ) : (
                    <>
                      <Camera className="w-4 h-4" />
                      {examPhotoResult
                        ? isWorkshop
                          ? "Trocar foto do veículo/painel"
                          : "Trocar foto do pedido médico"
                        : isWorkshop
                        ? "Tirar / Enviar Foto do Painel ou Problema"
                        : "Tirar / Enviar Foto da Guia"}
                    </>
                  )}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={readingPhoto}
                    className="hidden"
                    onChange={handleReadExamPhoto}
                  />
                </label>

                {examPhotoResult && (
                  <div className="p-2.5 rounded-lg bg-white border border-blue-200 text-[11px] space-y-1.5">
                    {examPhotoResult.summary && (
                      <p className="font-semibold text-slate-800 leading-snug">{examPhotoResult.summary}</p>
                    )}
                    {Array.isArray(examPhotoResult.exams) && examPhotoResult.exams.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {examPhotoResult.exams.map((ex, i) => (
                          <span
                            key={i}
                            className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-800 border border-blue-200 font-bold"
                          >
                            ✓ {ex}
                          </span>
                        ))}
                      </div>
                    )}
                    {examPhotoResult.fasting_note && (
                      <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-1 font-semibold">
                        ⚠️ {examPhotoResult.fasting_note}
                      </p>
                    )}
                  </div>
                )}
              </div>
              )}

              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5 flex items-center gap-1">
                  {isWorkshop ? <Wrench className="w-3.5 h-3.5" /> : isSalon ? <CalendarDays className="w-3.5 h-3.5" /> : <Stethoscope className="w-3.5 h-3.5" />}{" "}
                  {isWorkshop ? "Serviço / Revisão *" : isSalon ? "Serviço Desejado *" : "Consulta / Exame / Serviço *"}
                </label>
                {serviceSelectOptions.length > 0 ? (
                  <select
                    required
                    value={serviceTitle}
                    onChange={(e) => setServiceTitle(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                  >
                    <option value="">
                      {isWorkshop ? "Escolha o serviço ou revisão..." : isSalon ? "Escolha o serviço (corte, barba, escova...)..." : "Escolha a consulta ou exame..."}
                    </option>
                    {serviceSelectOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    required
                    value={serviceTitle}
                    onChange={(e) => setServiceTitle(e.target.value)}
                    placeholder={isWorkshop ? "Ex: Alinhamento + Balanceamento" : isSalon ? "Ex: Corte Degradê + Barba" : "Ex: Consulta Clínico Geral"}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                )}
              </div>

              {activeTeam.length > 0 && (
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5 flex items-center gap-1">
                    <User className="w-3.5 h-3.5" /> {isWorkshop ? "Técnico / Setor (opcional)" : "Profissional (opcional)"}
                  </label>
                  <select
                    value={professionalName}
                    onChange={(e) => setProfessionalName(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                  >
                    <option value="">
                      {isWorkshop ? "Qualquer mecânico disponível" : "Qualquer profissional disponível"}
                    </option>
                    {activeTeam.map((m, idx) => (
                      <option key={idx} value={m.name}>
                        {m.name} {m.specialty ? `— ${m.specialty}` : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Data *</label>
                  <input
                    type="date"
                    required
                    min={todayISO()}
                    value={dateStr}
                    onChange={(e) => setDateStr(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
                {!isSalon && (
                <div>
                  <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">
                    {isWorkshop ? "Veículo (Modelo / Ano) *" : "Particular / Convênio"}
                  </label>
                  {isWorkshop ? (
                    <input
                      type="text"
                      required
                      placeholder="Ex: Hilux 2021 • ABC-1D23"
                      value={insurancePlan}
                      onChange={(e) => setInsurancePlan(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                    />
                  ) : (
                    <select
                      value={insurancePlan}
                      onChange={(e) => setInsurancePlan(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                    >
                      {planOptions.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                )}
              </div>

              {/* Grade de Horários Livres */}
              <div>
                <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5 flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> Horários Disponíveis em {formatDateBR(dateStr)} *
                </label>
                {slotsData.loading ? (
                  <p className="text-xs text-slate-400 py-3">Buscando horários livres...</p>
                ) : slotsData.closed_day ? (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold leading-relaxed">
                    📅 {slotsData.schedule_reason || "Não há atendimento nesta data."} Escolha outro dia no calendário acima!
                  </div>
                ) : slotsData.available_slots.length === 0 ? (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                    Todos os horários deste dia já estão ocupados. Selecione outra data!
                  </div>
                ) : (
                  <div className="grid grid-cols-4 gap-2 max-h-44 overflow-y-auto pr-1">
                    {slotsData.available_slots.map((slot) => {
                      const active = selectedTime === slot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setSelectedTime(slot)}
                          style={active ? themeBgStyle : undefined}
                          className={`py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                            active
                              ? `${themeBg} text-white border-transparent shadow`
                              : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                        >
                          {slot}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-3 pt-3 border-t border-slate-200">
                <input
                  type="text"
                  required
                  placeholder={isWorkshop || isSalon ? "Seu nome completo *" : "Nome completo do paciente *"}
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                />
                <div>
                  <input
                    type="tel"
                    required
                    minLength={10}
                    placeholder="WhatsApp / Telefone com DDD (obrigatório p/ confirmação) *"
                    value={patientPhone}
                    onChange={(e) => setPatientPhone(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    {isWorkshop
                      ? "📲 Usado pela oficina para confirmar o horário e avisar quando seu veículo estiver pronto!"
                      : isSalon
                      ? "📲 Usado pela equipe para confirmar seu horário e enviar lembrete no WhatsApp!"
                      : "📲 Usado pela recepção para confirmar seu horário e enviar lembrete no WhatsApp."}
                  </p>
                </div>
                <textarea
                  rows={2}
                  maxLength={250}
                  placeholder={
                    isWorkshop
                      ? "Sintoma / KM / Observações (opcional — ex: barulho na roda dianteira, revisão 50.000 km...)"
                      : isSalon
                      ? "Observações (opcional — ex: corte degradê, preferência de profissional...)"
                      : "Observações (opcional — ex: 1ª consulta, retorno, nome da empresa p/ ASO...)"
                  }
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none resize-none"
                />
              </div>
            </form>
          )}
        </div>

        {!confirmedAppt && (
          <div className="p-5 border-t border-slate-200 bg-slate-50">
            <button
              type="submit"
              form="booking-form"
              disabled={submitting || !selectedTime}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              <CalendarDays className="w-5 h-5" />
              {submitting
                ? "Confirmando..."
                : selectedTime
                ? `Confirmar Agendamento (${selectedTime})`
                : "Escolha um horário acima"}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
