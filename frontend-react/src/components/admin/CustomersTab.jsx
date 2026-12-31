import { useEffect, useMemo, useState } from "react";
import {
  Users,
  Download,
  MessageCircle,
  Search,
  Star,
  Clock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "../../services/api";
import { useDialog } from "../ui/DialogProvider";

function formatMoney(v) {
  return Number(v || 0).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

function formatDateBr(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString("pt-BR");
  } catch {
    return "—";
  }
}

function cleanWaPhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.startsWith("55") ? digits : `55${digits}`;
}

function defaultCampaignFor(btype, companyName, publicUrl) {
  const co = companyName || "nossa empresa";
  if (btype === "clinic") {
    return `Olá, {nome}! Tudo bem? Aqui é da ${co}. Passando para saber se está tudo certinho e lembrar que nossa agenda está aberta caso precise de retorno ou novo exame! Pode responder por aqui mesmo ou agendar online: ${publicUrl}`;
  }
  if (btype === "workshop") {
    return `Olá, {nome}! Tudo bem? Aqui é da ${co}. Passando pra lembrar da revisão preventiva / troca de óleo do seu veículo! Se quiser garantir um horário sem fila, é só responder por aqui ou agendar no link: ${publicUrl}`;
  }
  return `Oi, {nome}! Tudo bem? Aqui é da ${co}! Passando pra avisar que hoje temos novidades e promoções fresquinhas pra você. Quer fazer seu pedido direto sem fila? ${publicUrl}`;
}

export default function CustomersTab({ defaultSlug }) {
  const dialog = useDialog();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState("all"); // all | vip | whatsapp | inactive
  const [campaignTemplate, setCampaignTemplate] = useState("");
  const [templateInitialized, setTemplateInitialized] = useState(false);

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://omnisite-ai.onrender.com";
  const publicUrl = defaultSlug
    ? `${origin}/loja/${encodeURIComponent(defaultSlug)}`
    : origin;

  async function loadCustomers() {
    if (!defaultSlug) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        `${API_BASE_URL}/companies/${encodeURIComponent(defaultSlug)}/customers`,
        { headers: getAuthHeaders() }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.detail || "Não foi possível carregar sua base de clientes.");
        setData(null);
      } else {
        setData(json);
        if (!templateInitialized) {
          setCampaignTemplate(
            defaultCampaignFor(json.business_type, json.company_name, publicUrl)
          );
          setTemplateInitialized(true);
        }
      }
    } catch {
      setError("Erro de conexão ao carregar a base de clientes.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCustomers();
  }, [defaultSlug]);

  const btype = data?.business_type || "delivery";
  const isClinic = btype === "clinic";
  const isWorkshop = btype === "workshop";
  const isSalon = btype === "salon";
  const isBooking = isClinic || isWorkshop || isSalon;

  const entityLabel = isClinic ? "Pacientes" : "Clientes";
  const extraColLabel = isClinic
    ? "Convênio"
    : isWorkshop
    ? "Veículo / Placa"
    : "Endereço / Bairro";

  const filteredCustomers = useMemo(() => {
    const list = data?.customers || [];
    const q = search.trim().toLowerCase();
    return list.filter((c) => {
      if (filterMode === "vip" && (c.interactions_count || 0) < 2) return false;
      if (filterMode === "whatsapp" && !cleanWaPhone(c.phone)) return false;
      if (
        filterMode === "inactive" &&
        (c.days_since_last_visit === null || c.days_since_last_visit < 15)
      ) {
        return false;
      }
      if (!q) return true;
      const hay = `${c.name} ${c.phone} ${c.extra_info} ${c.last_summary}`.toLowerCase();
      return hay.includes(q);
    });
  }, [data, search, filterMode]);

  function openWhatsAppFor(customer) {
    const phone = cleanWaPhone(customer.phone);
    if (!phone) return;
    const firstName =
      String(customer.name || "Cliente")
        .trim()
        .split(/\s+/)[0] || "Cliente";
    const text = (campaignTemplate || "").replace(/\{nome\}/gi, firstName);
    window.open(
      `https://wa.me/${phone}?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener,noreferrer"
    );
  }

  function handleExportCsv() {
    if (!filteredCustomers.length) {
      dialog.toast({
        title: "Lista vazia",
        message: "Nenhum cliente na lista filtrada para exportar.",
        tone: "warning",
      });
      return;
    }
    const headers = [
      "Nome",
      "Telefone/WhatsApp",
      isBooking ? "Atendimentos" : "Pedidos",
      ...(isBooking ? [] : ["Total Gasto (R$)"]),
      extraColLabel,
      "Ultimo Pedido/Servico",
      "Ultima Visita",
      "Canais",
    ];

    const escapeCell = (val) => {
      const s = String(val ?? "").replace(/"/g, '""');
      return `"${s}"`;
    };

    const rows = filteredCustomers.map((c) => [
      c.name,
      c.phone || "",
      c.interactions_count || 0,
      ...(isBooking ? [] : [Number(c.total_spent || 0).toFixed(2).replace(".", ",")]),
      c.extra_info || "",
      c.last_summary || "",
      formatDateBr(c.last_visit),
      (c.channels || []).join(", "),
    ]);

    const csv =
      "\uFEFF" +
      [headers, ...rows].map((r) => r.map(escapeCell).join(";")).join("\r\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `clientes-${defaultSlug || "empresa"}-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  const summary = data?.summary || {
    total_customers: 0,
    recurring_customers: 0,
    whatsapp_customers: 0,
    inactive_15d: 0,
    total_spent_all: 0,
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold uppercase tracking-wider mb-1.5">
              <ShieldCheck className="w-3.5 h-3.5" /> Base 100% Privada da Sua Empresa
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
              <Users className="w-6 h-6 text-blue-600" /> Meus {entityLabel} (CRM)
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Todos os contatos captados pelo site, agenda e WhatsApp IA organizados automaticamente — exporte para Excel ou chame no WhatsApp em 1 clique!
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={loadCustomers}
              disabled={loading}
              className="px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Atualizar
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={loading || filteredCustomers.length === 0}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-extrabold text-xs shadow flex items-center gap-1.5 transition cursor-pointer"
            >
              <Download className="w-4 h-4" /> Exportar Excel (CSV)
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-semibold">
          {error}
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Total de {entityLabel}
          </p>
          <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
            {summary.total_customers}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Unificados por telefone</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600 flex items-center gap-1">
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" /> VIP / Recorrentes
          </p>
          <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
            {summary.recurring_customers}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">2 ou mais visitas/pedidos</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 flex items-center gap-1">
            <MessageCircle className="w-3.5 h-3.5" /> Com WhatsApp
          </p>
          <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
            {summary.whatsapp_customers}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">Prontos p/ chamar em 1 clique</p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-rose-500 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" /> Sumidos (15+ dias)
          </p>
          <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">
            {summary.inactive_15d}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            {isBooking ? "Ótimos p/ lembrar retorno" : "Ótimos p/ mandar cupom"}
          </p>
        </div>
      </div>

      {/* Caixa de Mensagem Rápida de Reativação / Promoção */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-extrabold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-emerald-600" /> Mensagem Padrão do Botão "Chamar no Zap"
          </label>
          <span className="text-[11px] text-slate-500">
            Use <code className="px-1.5 py-0.5 rounded bg-slate-100 font-bold text-slate-700">{"{nome}"}</code> para colocar o primeiro nome automático!
          </span>
        </div>
        <textarea
          rows={2}
          value={campaignTemplate}
          onChange={(e) => setCampaignTemplate(e.target.value)}
          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm focus:border-emerald-500 outline-none"
        />
      </div>

      {/* Barra de Busca + Filtros */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Buscar por nome, telefone, ${extraColLabel.toLowerCase()} ou serviço...`}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-blue-500 outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "all", label: `Todos (${summary.total_customers})` },
              { id: "vip", label: `⭐ VIP (${summary.recurring_customers})` },
              { id: "whatsapp", label: `💬 WhatsApp (${summary.whatsapp_customers})` },
              { id: "inactive", label: `⏰ 15+ dias (${summary.inactive_15d})` },
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilterMode(f.id)}
                className={`px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  filterMode === f.id
                    ? "bg-slate-900 text-white shadow"
                    : "bg-slate-100 hover:bg-slate-200 text-slate-700"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Lista / Tabela */}
        {loading ? (
          <div className="py-12 text-center text-sm text-slate-500">
            Carregando base de {entityLabel.toLowerCase()}...
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="py-12 text-center space-y-1">
            <p className="text-sm font-bold text-slate-700">
              Nenhum registro encontrado com esse filtro.
            </p>
            <p className="text-xs text-slate-500">
              Assim que entrarem pedidos, agendamentos ou conversas no WhatsApp IA, os clientes aparecem aqui automaticamente!
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                  <th className="py-3 pr-3">{isClinic ? "Paciente" : "Cliente"}</th>
                  <th className="py-3 px-3">Contato</th>
                  <th className="py-3 px-3 text-center">
                    {isBooking ? "Visitas" : "Pedidos"}
                  </th>
                  {!isBooking && <th className="py-3 px-3">Total Gasto</th>}
                  <th className="py-3 px-3">{extraColLabel}</th>
                  <th className="py-3 px-3">Último Registro</th>
                  <th className="py-3 pl-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs sm:text-sm">
                {filteredCustomers.map((c) => {
                  const hasPhone = Boolean(cleanWaPhone(c.phone));
                  const isVip = (c.interactions_count || 0) >= 2;
                  return (
                    <tr key={c.key} className="hover:bg-slate-50/80 transition">
                      <td className="py-3.5 pr-3">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-slate-900">{c.name}</span>
                          {isVip && (
                            <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-extrabold">
                              VIP
                            </span>
                          )}
                        </div>
                        {c.last_summary && (
                          <p className="text-[11px] text-slate-500 truncate max-w-[230px] mt-0.5">
                            {c.last_summary}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-3 font-medium text-slate-700 whitespace-nowrap">
                        {c.phone || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="py-3.5 px-3 text-center">
                        <span className="inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 font-extrabold text-xs">
                          {c.interactions_count}
                        </span>
                      </td>
                      {!isBooking && (
                        <td className="py-3.5 px-3 font-bold text-emerald-700 whitespace-nowrap">
                          {formatMoney(c.total_spent)}
                        </td>
                      )}
                      <td className="py-3.5 px-3 text-xs text-slate-600 max-w-[180px] truncate">
                        {c.extra_info || "—"}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className="text-xs font-semibold text-slate-700 block">
                          {formatDateBr(c.last_visit)}
                        </span>
                        {c.days_since_last_visit !== null && (
                          <span className="text-[10px] text-slate-400">
                            {c.days_since_last_visit === 0
                              ? "Hoje"
                              : `há ${c.days_since_last_visit} dia(s)`}
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                        {hasPhone ? (
                          <button
                            type="button"
                            onClick={() => openWhatsAppFor(c)}
                            className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs inline-flex items-center gap-1.5 shadow-sm transition cursor-pointer"
                            title="Abrir conversa no WhatsApp com a mensagem padrão"
                          >
                            <MessageCircle className="w-3.5 h-3.5" /> Chamar no Zap
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Sem telefone</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
