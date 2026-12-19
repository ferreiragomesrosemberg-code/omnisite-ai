import { useState, useEffect, useRef } from "react";
import { Bell, Printer, RefreshCw, DollarSign, ShoppingBag, Clock, Power, MessageCircle, MapPin } from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "../../services/api";
import { parsePrice, formatBRL } from "../CartDrawer";

function playBeep() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1174, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  } catch (e) {
    console.warn("Áudio bloqueado pelo navegador:", e);
  }
}

function showDesktopNotification(order) {
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(`🛒 Novo Pedido #${order.id} - ${order.customer_name}`, {
      body: `${order.total_display} • ${order.delivery_type} (${order.payment_method})`,
    });
  }
}

function printThermalReceipt(order, companyName) {
  const win = window.open("", "_blank", "width=340,height=600");
  if (!win) return alert("Permita pop-ups para imprimir a comanda.");

  const dateStr = new Date(order.created_at).toLocaleString("pt-BR");
  win.document.write(`
    <html>
      <head>
        <title>Comanda #${order.id}</title>
        <style>
          body { font-family: monospace; width: 72mm; margin: 0 auto; padding: 8px; font-size: 13px; color: #000; }
          .center { text-align: center; }
          .line { border-top: 1px dashed #000; margin: 8px 0; }
          pre { font-family: monospace; white-space: pre-wrap; margin: 0; font-size: 13px; }
        </style>
      </head>
      <body>
        <div class="center">
          <strong>${companyName}</strong><br/>
          PEDIDO #${order.id}<br/>
          <small>${dateStr}</small>
        </div>
        <div class="line"></div>
        <strong>Cliente:</strong> ${order.customer_name}<br/>
        <strong>Tipo:</strong> ${order.delivery_type}<br/>
        ${order.address ? `<strong>End:</strong> ${order.address}<br/>` : ""}
        <strong>Pag:</strong> ${order.payment_method}<br/>
        <div class="line"></div>
        <strong>ITENS:</strong>
        <pre>${order.items_text}</pre>
        <div class="line"></div>
        <div class="center"><strong>TOTAL: ${order.total_display}</strong></div>
        <script>window.onload = function() { window.print(); window.close(); }</script>
      </body>
    </html>
  `);
  win.document.close();
}

const STATUS_BADGE = {
  aguardando_pix: "bg-purple-100 text-purple-800 border border-purple-200",
  novo: "bg-amber-100 text-amber-800",
  em_preparo: "bg-blue-100 text-blue-800",
  concluido: "bg-emerald-100 text-emerald-800",
  cancelado: "bg-rose-100 text-rose-700",
};

const STATUS_LABEL = {
  aguardando_pix: "⏳ Aguardando Pix",
  novo: "Novo",
  em_preparo: "Em Preparo",
  concluido: "Concluído",
  cancelado: "Cancelado",
};

export default function OrdersTab({ companies, defaultSlug, role }) {
  const [selectedSlug, setSelectedSlug] = useState(defaultSlug || companies[0]?.slug || "");
  const [orders, setOrders] = useState([]);
  const [alertsEnabled, setAlertsEnabled] = useState(false);
  const [autoPrint, setAutoPrint] = useState(false);
  const [isStoreOpen, setIsStoreOpen] = useState(true);
  const [togglingOpen, setTogglingOpen] = useState(false);
  const lastOrderIdRef = useRef(null);

  useEffect(() => {
    if (!selectedSlug && companies.length > 0) {
      setSelectedSlug(companies[0].slug);
    }
  }, [companies, selectedSlug]);

  useEffect(() => {
    if (!selectedSlug) return;
    fetch(`${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setIsStoreOpen(data.is_open !== false);
      })
      .catch(() => {});
  }, [selectedSlug]);

  async function toggleStoreOpen() {
    if (!selectedSlug || togglingOpen) return;
    setTogglingOpen(true);
    try {
      const nextState = !isStoreOpen;
      const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ is_open: nextState }),
      });
      if (res.ok) {
        const updated = await res.json();
        setIsStoreOpen(updated.is_open !== false);
      }
    } finally {
      setTogglingOpen(false);
    }
  }

  async function fetchOrders(checkAlert = false) {
    if (!selectedSlug) return;
    const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}/orders`, {
      headers: getAuthHeaders(),
    });
    if (!res.ok) return;
    const list = await res.json();

    if (list.length > 0) {
      const newest = list[0];
      if (checkAlert && lastOrderIdRef.current !== null && newest.id > lastOrderIdRef.current) {
        if (alertsEnabled) {
          playBeep();
          showDesktopNotification(newest);
        }
        if (autoPrint) {
          printThermalReceipt(newest, currentCompanyName);
        }
      }
      lastOrderIdRef.current = newest.id;
    } else if (lastOrderIdRef.current === null) {
      lastOrderIdRef.current = 0;
    }
    setOrders(list);
  }

  useEffect(() => {
    lastOrderIdRef.current = null;
    fetchOrders(false);
    const timer = setInterval(() => fetchOrders(true), 5000);
    return () => clearInterval(timer);
  }, [selectedSlug, alertsEnabled, autoPrint]);

  async function enableAlerts() {
    playBeep();
    if ("Notification" in window && Notification.permission !== "granted") {
      await Notification.requestPermission();
    }
    setAlertsEnabled(true);
  }

  async function updateStatus(orderId, status) {
    await fetch(`${API_BASE_URL}/orders/${orderId}/status`, {
      method: "PUT",
      headers: getAuthHeaders(),
      body: JSON.stringify({ status }),
    });
    fetchOrders(false);
  }

  const currentCompanyName =
    companies.find((c) => c.slug === selectedSlug)?.name || selectedSlug || "Empresa";

  const todayStr = new Date().toLocaleDateString("pt-BR");
  const todayOrders = orders.filter(
    (o) => new Date(o.created_at).toLocaleDateString("pt-BR") === todayStr && o.status !== "cancelado"
  );
  const todayRevenue = todayOrders.reduce((acc, o) => acc + parsePrice(o.total_display), 0);
  const openOrdersCount = orders.filter(
    (o) => o.status === "novo" || o.status === "em_preparo" || o.status === "aguardando_pix"
  ).length;

  return (
    <div className="space-y-6">
      {/* Resumo do Dia */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-slate-400">Pedidos Hoje</p>
            <p className="text-2xl font-extrabold text-slate-900">{todayOrders.length}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <DollarSign className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-slate-400">Faturamento Hoje</p>
            <p className="text-2xl font-extrabold text-emerald-700">{formatBRL(todayRevenue)}</p>
          </div>
        </div>
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex items-center gap-4">
          <div className="w-11 h-11 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold uppercase text-slate-400">Em Aberto</p>
            <p className="text-2xl font-extrabold text-amber-700">{openOrdersCount}</p>
          </div>
        </div>
      </div>
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-extrabold text-slate-900">Pedidos ao Vivo</h2>
          <p className="text-xs text-slate-500">Atualiza automaticamente a cada 5 segundos.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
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

          <button
            onClick={toggleStoreOpen}
            disabled={togglingOpen}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer border ${
              isStoreOpen
                ? "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-xs"
                : "bg-rose-100 hover:bg-rose-200 text-rose-800 border-rose-300"
            }`}
            title="Abre ou fecha a loja imediatamente no site e no WhatsApp IA"
          >
            <Power className="w-4 h-4" />
            {isStoreOpen ? "Loja ABERTA" : "Loja FECHADA"}
          </button>

          <button
            onClick={enableAlerts}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
              alertsEnabled
                ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                : "bg-amber-500 hover:bg-amber-600 text-white shadow"
            }`}
          >
            <Bell className="w-4 h-4" />
            {alertsEnabled ? "Som & Notificações Ativos" : "Ativar Som & Notificações PC"}
          </button>

          <button
            onClick={() => setAutoPrint((prev) => !prev)}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
              autoPrint
                ? "bg-blue-100 text-blue-800 border border-blue-200"
                : "bg-slate-100 hover:bg-slate-200 text-slate-700"
            }`}
            title="Imprime automaticamente assim que chegar um pedido novo"
          >
            <Printer className="w-4 h-4" />
            {autoPrint ? "Auto-Imprimir: LIGADO" : "Auto-Imprimir: Desligado"}
          </button>

          <button
            onClick={() => fetchOrders(false)}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
            title="Atualizar agora"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 text-sm">
          Nenhum pedido recebido ainda para esta empresa.
        </div>
      ) : (
        <div className="grid gap-4">
          {orders.map((o) => (
            <div key={o.id} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-extrabold text-slate-900">Pedido #{o.id}</span>
                  <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full uppercase ${STATUS_BADGE[o.status] || "bg-slate-100"}`}>
                    {STATUS_LABEL[o.status] || o.status.replace("_", " ")}
                  </span>
                  {o.source === "whatsapp" && (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      📱 WhatsApp
                    </span>
                  )}
                  <span className="text-xs text-slate-400">
                    {new Date(o.created_at).toLocaleString("pt-BR")}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-800">
                  {o.customer_name}
                  {o.customer_phone ? ` (${o.customer_phone})` : ""} • {o.delivery_type} • {o.payment_method} •{" "}
                  <span className="text-emerald-700">{o.total_display}</span>
                </p>
                {o.address && (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs text-slate-500">📍 {o.address}</p>
                    {(() => {
                      const match = o.address.match(/https?:\/\/(?:www\.)?(?:google\.com\/maps|maps\.google\.com)\S+/i);
                      if (!match) return null;
                      return (
                        <a
                          href={match[0]}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold"
                        >
                          <MapPin className="w-3 h-3" /> Abrir GPS no Maps
                        </a>
                      );
                    })()}
                  </div>
                )}
                <pre className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-100 whitespace-pre-wrap font-sans mt-2">
                  {o.items_text}
                </pre>
              </div>

              <div className="flex flex-wrap md:flex-col gap-2 shrink-0">
                <button
                  onClick={() => printThermalReceipt(o, currentCompanyName)}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> Imprimir Comanda
                </button>
                {o.customer_phone && (
                  <a
                    href={`https://wa.me/${o.customer_phone.replace(/\D/g, "").startsWith("55") ? o.customer_phone.replace(/\D/g, "") : `55${o.customer_phone.replace(/\D/g, "")}`}?text=${encodeURIComponent(`Olá ${o.customer_name}! Sobre o seu Pedido #${o.id} na ${currentCompanyName}...`)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-4 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-bold flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4" /> Chamar no WhatsApp
                  </a>
                )}
                <div className="flex gap-1.5">
                  <button
                    onClick={() => updateStatus(o.id, "em_preparo")}
                    className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-xs font-semibold cursor-pointer"
                  >
                    {o.status === "aguardando_pix" ? "Pix OK / Preparar" : "Em Preparo"}
                  </button>
                  <button
                    onClick={() => updateStatus(o.id, "concluido")}
                    className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold cursor-pointer"
                  >
                    Concluir
                  </button>
                  <button
                    onClick={() => updateStatus(o.id, "cancelado")}
                    className="px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
