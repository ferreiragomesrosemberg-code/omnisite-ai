import { useEffect, useState } from "react";
import { MessageCircle, RefreshCw, Trash2, UserPlus, MapPin, Building2 } from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "../../services/api";
import { useDialog } from "../ui/DialogProvider";

const STATUS_STYLE = {
  novo: "bg-emerald-100 text-emerald-800 border-emerald-200",
  em_contato: "bg-blue-100 text-blue-800 border-blue-200",
  cliente: "bg-purple-100 text-purple-800 border-purple-200",
  descartado: "bg-slate-100 text-slate-600 border-slate-200",
};

const STATUS_LABEL = {
  novo: "Novo",
  em_contato: "Em Contato",
  cliente: "Virou Cliente",
  descartado: "Descartado",
};

export default function LeadsTab() {
  const dialog = useDialog();
  const [leads, setLeads] = useState([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  async function loadLeads(silent = false) {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`${API_BASE_URL}/leads`, {
        headers: getAuthHeaders(),
        cache: "no-store",
      });
      if (res.status === 401) {
        setErrorMsg("Sua sessão expirou! Clique em 'Sair' no menu à esquerda e faça login novamente para ver os interessados.");
        return;
      }
      if (res.ok) {
        setErrorMsg("");
        setLeads(await res.json());
      } else {
        setErrorMsg("Não foi possível carregar os interessados agora. Tente clicar em Atualizar.");
      }
    } catch {
      if (!silent) setErrorMsg("Sem conexão com o servidor agora. Tente novamente em instantes.");
    } finally {
      if (!silent) setLoading(false);
    }
  }

  useEffect(() => {
    loadLeads(false);
    const id = setInterval(() => loadLeads(true), 15000);
    return () => clearInterval(id);
  }, []);

  async function updateStatus(id, status) {
    const res = await fetch(`${API_BASE_URL}/leads/${id}`, {
      method: "PUT",
      headers: getAuthHeaders(),
      body: JSON.stringify({ status }),
    });
    if (res.ok) loadLeads();
  }

  async function deleteLead(lead) {
    const confirmed = await dialog.confirm({
      title: "Remover interessado?",
      message: `Deseja remover "${lead.name}" (${lead.business_name}) da lista de interessados?`,
      confirmText: "Remover",
      tone: "danger",
    });
    if (!confirmed) return;
    const res = await fetch(`${API_BASE_URL}/leads/${lead.id}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      loadLeads();
      dialog.toast({ title: "Interessado removido", message: `${lead.business_name} saiu da lista.`, tone: "success" });
    }
  }

  const newCount = leads.filter((l) => l.status === "novo").length;

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-emerald-600" /> Interessados — Teste 15 Dias Grátis
            {newCount > 0 && (
              <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                {newCount} novo(s)
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Empresas que preencheram o formulário na página inicial da CiberCosmos IA.
          </p>
        </div>

        <button
          onClick={() => loadLeads(false)}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} /> Atualizar
        </button>
      </div>

      {errorMsg && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl p-4 text-sm font-semibold">
          ⚠️ {errorMsg}
        </div>
      )}

      {leads.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 text-sm">
          Nenhuma solicitação de teste grátis recebida ainda. Compartilhe o link da sua página inicial!
        </div>
      ) : (
        <div className="grid gap-4">
          {leads.map((l) => {
            const digits = (l.whatsapp || "").replace(/\D/g, "");
            const waPhone = digits.startsWith("55") ? digits : `55${digits}`;
            const waMsg = encodeURIComponent(
              `Olá ${l.name}! Aqui é da CiberCosmos IA. Recebemos seu pedido de 15 dias grátis para a ${l.business_name}! Podemos montar seu cardápio hoje?`
            );
            return (
              <div
                key={l.id}
                className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-extrabold text-slate-900">{l.business_name}</span>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border uppercase ${
                        STATUS_STYLE[l.status] || "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {STATUS_LABEL[l.status] || l.status}
                    </span>
                    <span className="text-xs text-slate-400">
                      {new Date(l.created_at).toLocaleString("pt-BR")}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-700">
                    👤 {l.name} • 📱 {l.whatsapp}
                  </p>
                  <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    {l.segment && (
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5" /> {l.segment}
                      </span>
                    )}
                    {l.city && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" /> {l.city}
                      </span>
                    )}
                  </div>
                  {l.notes && (
                    <p className="text-xs text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-100 mt-1 whitespace-pre-line">
                      💬 {l.notes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap md:flex-col gap-2 shrink-0">
                  {digits.length >= 8 && (
                    <a
                      href={`https://wa.me/${waPhone}?text=${waMsg}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <MessageCircle className="w-4 h-4" /> Chamar no WhatsApp
                    </a>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      onClick={() => updateStatus(l.id, "em_contato")}
                      className="px-2.5 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold cursor-pointer"
                    >
                      Em Contato
                    </button>
                    <button
                      onClick={() => updateStatus(l.id, "cliente")}
                      className="px-2.5 py-1.5 rounded-lg bg-purple-50 text-purple-700 hover:bg-purple-100 text-xs font-semibold cursor-pointer"
                    >
                      Virou Cliente
                    </button>
                    <button
                      onClick={() => deleteLead(l)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-500 hover:bg-rose-600 hover:text-white text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Excluir
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
