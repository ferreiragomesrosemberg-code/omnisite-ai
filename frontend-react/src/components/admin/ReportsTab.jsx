import { useState, useEffect } from "react";
import {
  BarChart3,
  DollarSign,
  ShoppingBag,
  TrendingUp,
  MessageCircle,
  Globe,
  RefreshCw,
  Award,
  Tag,
  Truck,
  CreditCard,
  CalendarDays,
  CheckCircle2,
  Camera,
  Users,
  Clock,
} from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "../../services/api";
import { formatBRL } from "../CartDrawer";

const PERIOD_OPTIONS = [
  { label: "Hoje (24h)", days: 1 },
  { label: "7 dias", days: 7 },
  { label: "30 dias", days: 30 },
  { label: "Todo período", days: 0 },
];

export default function ReportsTab({ companies, defaultSlug, role }) {
  const [selectedSlug, setSelectedSlug] = useState(defaultSlug || companies[0]?.slug || "");
  const [days, setDays] = useState(30);
  const [ifoodRate, setIfoodRate] = useState(20);
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!selectedSlug && companies.length > 0) {
      setSelectedSlug(companies[0].slug);
    }
  }, [companies, selectedSlug]);

  async function loadReport() {
    if (!selectedSlug) return;
    setLoading(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}/reports?days=${days}`,
        { headers: getAuthHeaders() }
      );
      if (res.ok) {
        setReport(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReport();
  }, [selectedSlug, days]);

  const isClinic = report?.business_type === "clinic";
  const isWorkshop = report?.business_type === "workshop";
  const isSalon = report?.business_type === "salon";
  const isBookingMode = isClinic || isWorkshop || isSalon;
  const apptRep = report?.appointments_report || null;

  const totalRevenue = report?.total_revenue || 0;
  const totalOrders = report?.total_orders || 0;
  const avgTicket = report?.average_ticket || 0;
  const waOrders = report?.by_source?.whatsapp || 0;
  const webOrders = report?.by_source?.web || 0;
  const waPct = totalOrders > 0 ? Math.round((waOrders / totalOrders) * 100) : 0;
  const webPct = totalOrders > 0 ? 100 - waPct : 0;
  const estimatedSavings = totalRevenue * (ifoodRate / 100);
  const maxItemQty = report?.top_items?.[0]?.qty || 1;

  const totalAppts = apptRep?.total_appointments || 0;
  const apptWa = apptRep?.by_source?.whatsapp || 0;
  const apptWeb = apptRep?.by_source?.web || 0;
  const apptManual = apptRep?.by_source?.manual || 0;
  const apptWaPct = totalAppts > 0 ? Math.round((apptWa / totalAppts) * 100) : 0;
  const apptWebPct = totalAppts > 0 ? Math.round((apptWeb / totalAppts) * 100) : 0;
  const apptManualPct = totalAppts > 0 ? Math.max(0, 100 - apptWaPct - apptWebPct) : 0;
  const maxApptSrvQty = apptRep?.top_services?.[0]?.qty || 1;
  const maxApptProfQty = apptRep?.top_professionals?.[0]?.qty || 1;
  const minsSaved = apptRep?.estimated_minutes_saved || 0;
  const timeSavedLabel =
    minsSaved >= 60 ? `${Math.floor(minsSaved / 60)}h ${minsSaved % 60}min` : `${minsSaved} min`;

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Filtros */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-blue-600" />{" "}
            {isWorkshop
              ? "Relatórios da Oficina & Agenda"
              : isClinic
              ? "Relatórios da Clínica & Agenda"
              : "Relatórios & Economia"}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isBookingMode
              ? "Acompanhe agendamentos, atendimentos automatizados, serviços mais procurados e desempenho da equipe."
              : "Acompanhe vendas diretas, itens campeões e quanto você economizou em taxas de marketplace."}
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
                  {c.name}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200">
            {PERIOD_OPTIONS.map((p) => (
              <button
                key={p.days}
                type="button"
                onClick={() => setDays(p.days)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  days === p.days
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadReport}
            disabled={loading}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
            title="Atualizar dados"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {isBookingMode ? (
        <>
          {/* Card Destaque: Produtividade da Automação (Clínica / Oficina) */}
          <div
            className={`rounded-2xl p-6 md:p-8 text-white shadow-lg ${
              isWorkshop
                ? "bg-gradient-to-r from-amber-600 to-orange-600"
                : "bg-gradient-to-r from-cyan-600 to-blue-600"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider bg-white/15 px-3 py-1 rounded-full">
                  <Clock className="w-3.5 h-3.5" /> Tempo Economizado no Atendimento Automático
                </span>
                <p className="text-3xl md:text-4xl font-black pt-2">{timeSavedLabel}</p>
                <p className="text-xs sm:text-sm text-white/90">
                  <strong>{apptRep?.automated_appointments || 0}</strong> agendamento(s) feitos sozinhos pelo{" "}
                  <strong>WhatsApp IA</strong> e <strong>Site</strong> — sem interromper{" "}
                  {isWorkshop ? "o mecânico no pátio" : "a recepção no balcão"}.
                </p>
              </div>
              <div className="bg-white/15 backdrop-blur-xs rounded-2xl px-5 py-3.5 border border-white/25 text-center">
                <p className="text-[11px] font-bold uppercase text-white/85">Taxa de Presença</p>
                <p className="text-3xl font-black">{apptRep?.attendance_rate ?? 100}%</p>
              </div>
            </div>
          </div>

          {/* KPIs Agenda */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase text-slate-400">Agendamentos Válidos</span>
                <CalendarDays className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-2xl font-extrabold text-slate-900">{totalAppts}</p>
              <p className="text-[11px] text-slate-500 mt-1">
                {apptRep?.cancelled_appointments || 0} cancelado(s) no período
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase text-slate-400">
                  {isWorkshop ? "Veículos Prontos" : "Atendimentos Concluídos"}
                </span>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-extrabold text-emerald-700">{apptRep?.completed_appointments || 0}</p>
              <p className="text-[11px] text-slate-500 mt-1">
                {apptRep?.confirmed_appointments || 0} confirmado(s) / em andamento
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase text-slate-400">Via WhatsApp IA</span>
                <MessageCircle className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-extrabold text-slate-900">{apptWa}</p>
              <p className="text-[11px] text-slate-500 mt-1">{apptWaPct}% do total de agendamentos</p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase text-slate-400">
                  {isWorkshop ? "Fotos de Painel/Peça" : "Guias Médicas (Foto IA)"}
                </span>
                <Camera className="w-4 h-4 text-purple-600" />
              </div>
              <p className="text-2xl font-extrabold text-slate-900">{apptRep?.with_photo_attachment || 0}</p>
              <p className="text-[11px] text-slate-500 mt-1">Anexadas e lidas pela IA</p>
            </div>
          </div>

          {/* Origem + Ranking de Serviços e Profissionais */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
              <h3 className="text-sm font-extrabold uppercase text-slate-700">
                Origem dos Agendamentos
              </h3>

              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                    <span className="flex items-center gap-1.5 text-emerald-700">
                      <MessageCircle className="w-4 h-4" /> WhatsApp IA ({apptWa})
                    </span>
                    <span className="text-slate-700">{apptWaPct}%</span>
                  </div>
                  <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${apptWaPct}%` }} />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                    <span className="flex items-center gap-1.5 text-blue-700">
                      <Globe className="w-4 h-4" /> Site / Agendamento Online ({apptWeb})
                    </span>
                    <span className="text-slate-700">{apptWebPct}%</span>
                  </div>
                  <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-500 rounded-full" style={{ width: `${apptWebPct}%` }} />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                    <span className="flex items-center gap-1.5 text-slate-600">
                      <Users className="w-4 h-4" /> Manual / Balcão ({apptManual})
                    </span>
                    <span className="text-slate-700">{apptManualPct}%</span>
                  </div>
                  <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-slate-500 rounded-full" style={{ width: `${apptManualPct}%` }} />
                  </div>
                </div>
              </div>

              {Object.entries(apptRep?.by_plan || {}).length > 0 && (
                <div className="pt-4 border-t border-slate-100">
                  <p className="text-[11px] font-bold uppercase text-slate-400 mb-2">
                    {isWorkshop ? "Veículos Mais Atendidos" : "Particular vs Convênios"}
                  </p>
                  <div className="space-y-1 text-xs">
                    {Object.entries(apptRep.by_plan).map(([k, v]) => (
                      <div key={k} className="flex justify-between font-semibold text-slate-700">
                        <span className="truncate pr-2">{k}</span>
                        <span>{v}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-6">
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
                <h3 className="text-sm font-extrabold uppercase text-slate-700 flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-500" />{" "}
                  {isWorkshop ? "Serviços Mais Procurados" : "Consultas & Exames Mais Procurados"}
                </h3>
                {!apptRep?.top_services?.length ? (
                  <p className="text-sm text-slate-400 py-6 text-center">
                    Ainda não há agendamentos neste período.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {apptRep.top_services.map((item, idx) => (
                      <div key={item.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-slate-800 truncate pr-2">
                            {idx + 1}. {item.name}
                          </span>
                          <span className="text-slate-600 shrink-0">{item.qty}x</span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-amber-500 rounded-full"
                            style={{ width: `${Math.max(12, Math.round((item.qty / maxApptSrvQty) * 100))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {apptRep?.top_professionals?.length > 0 && (
                <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
                  <h3 className="text-sm font-extrabold uppercase text-slate-700 flex items-center gap-2">
                    <Users className="w-4 h-4 text-blue-600" />{" "}
                    {isWorkshop ? "Atendimentos por Técnico" : "Atendimentos por Especialista"}
                  </h3>
                  <div className="space-y-3">
                    {apptRep.top_professionals.map((item, idx) => (
                      <div key={item.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-slate-800 truncate pr-2">
                            {idx + 1}. {item.name}
                          </span>
                          <span className="text-slate-600 shrink-0">{item.qty}x</span>
                        </div>
                        <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className="h-full bg-blue-600 rounded-full"
                            style={{ width: `${Math.max(12, Math.round((item.qty / maxApptProfQty) * 100))}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          {/* Card Destaque: Economia vs iFood */}
      <div className="bg-gradient-to-r from-emerald-600 to-teal-600 rounded-2xl p-6 md:p-8 text-white shadow-lg">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider bg-white/15 px-3 py-1 rounded-full">
              <TrendingUp className="w-3.5 h-3.5" /> Economia em Taxas de iFood / Marketplace
            </span>
            <p className="text-3xl md:text-4xl font-black pt-2">
              {formatBRL(estimatedSavings)}
            </p>
            <p className="text-xs sm:text-sm text-emerald-100">
              Estimativa economizada sobre <strong>{formatBRL(totalRevenue)}</strong> em vendas diretas no seu canal próprio (taxa simulada: <strong>{ifoodRate}%</strong>).
            </p>
          </div>

          <div className="bg-white/10 backdrop-blur-xs rounded-xl p-3 border border-white/20">
            <p className="text-[11px] font-bold uppercase text-emerald-100 mb-1.5">
              Taxa do Marketplace:
            </p>
            <div className="flex gap-1.5">
              {[15, 20, 23, 27].map((rate) => (
                <button
                  key={rate}
                  type="button"
                  onClick={() => setIfoodRate(rate)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-extrabold transition cursor-pointer ${
                    ifoodRate === rate
                      ? "bg-white text-emerald-700 shadow"
                      : "bg-white/10 text-white hover:bg-white/20"
                  }`}
                >
                  {rate}%
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* KPIs Principais */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase text-slate-400">Faturamento Direto</span>
            <DollarSign className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">{formatBRL(totalRevenue)}</p>
          <p className="text-[11px] text-slate-500 mt-1">100% livre de comissão</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase text-slate-400">Pedidos Válidos</span>
            <ShoppingBag className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">{totalOrders}</p>
          <p className="text-[11px] text-slate-500 mt-1">
            {report?.cancelled_orders || 0} cancelado(s) no período
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase text-slate-400">Ticket Médio</span>
            <TrendingUp className="w-4 h-4 text-purple-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">{formatBRL(avgTicket)}</p>
          <p className="text-[11px] text-slate-500 mt-1">Valor médio por pedido</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase text-slate-400">Cupons Usados</span>
            <Tag className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900">{report?.coupons_used || 0}</p>
          <p className="text-[11px] text-slate-500 mt-1">Pedidos com código promocional</p>
        </div>
      </div>

      {/* Canais + Itens Mais Vendidos */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Canal de Vendas (WhatsApp IA vs Site) */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-5">
          <h3 className="text-sm font-extrabold uppercase text-slate-700">
            Origem dos Pedidos (WhatsApp IA vs Site)
          </h3>

          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                <span className="flex items-center gap-1.5 text-emerald-700">
                  <MessageCircle className="w-4 h-4" /> WhatsApp IA ({waOrders})
                </span>
                <span className="text-slate-700">
                  {formatBRL(report?.revenue_by_source?.whatsapp || 0)} ({waPct}%)
                </span>
              </div>
              <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all"
                  style={{ width: `${waPct}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-bold mb-1.5">
                <span className="flex items-center gap-1.5 text-blue-700">
                  <Globe className="w-4 h-4" /> Site / Cardápio Digital ({webOrders})
                </span>
                <span className="text-slate-700">
                  {formatBRL(report?.revenue_by_source?.web || 0)} ({webPct}%)
                </span>
              </div>
              <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-500 rounded-full transition-all"
                  style={{ width: `${webPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-4 border-t border-slate-100">
            <div>
              <p className="text-[11px] font-bold uppercase text-slate-400 flex items-center gap-1 mb-2">
                <Truck className="w-3.5 h-3.5" /> Entrega vs Retirada
              </p>
              <div className="space-y-1 text-xs">
                {Object.entries(report?.by_delivery_type || {}).length === 0 ? (
                  <p className="text-slate-400">Sem dados ainda</p>
                ) : (
                  Object.entries(report.by_delivery_type).map(([k, v]) => (
                    <div key={k} className="flex justify-between font-semibold text-slate-700">
                      <span>{k}</span>
                      <span>{v}</span>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-bold uppercase text-slate-400 flex items-center gap-1 mb-2">
                <CreditCard className="w-3.5 h-3.5" /> Pagamentos
              </p>
              <div className="space-y-1 text-xs">
                {Object.entries(report?.by_payment || {}).length === 0 ? (
                  <p className="text-slate-400">Sem dados ainda</p>
                ) : (
                  Object.entries(report.by_payment).map(([k, v]) => (
                    <div key={k} className="flex justify-between font-semibold text-slate-700">
                      <span>{k}</span>
                      <span>{v}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Ranking de Itens Mais Vendidos */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs space-y-4">
          <h3 className="text-sm font-extrabold uppercase text-slate-700 flex items-center gap-2">
            <Award className="w-4 h-4 text-amber-500" /> Itens Mais Vendidos
          </h3>

          {!report?.top_items?.length ? (
            <p className="text-sm text-slate-400 py-8 text-center">
              Ainda não há pedidos registrados neste período. Assim que entrarem vendas, o ranking aparece aqui!
            </p>
          ) : (
            <div className="space-y-3">
              {report.top_items.map((item, idx) => {
                const widthPct = Math.max(12, Math.round((item.qty / maxItemQty) * 100));
                return (
                  <div key={item.name} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <span className="text-slate-800 truncate pr-2">
                        {idx + 1}. {item.name}
                      </span>
                      <span className="text-slate-600 shrink-0">{item.qty} un.</span>
                    </div>
                    <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-amber-500 rounded-full"
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
}
