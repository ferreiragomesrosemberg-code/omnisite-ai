import { useState, useEffect, useRef } from "react";
import { Bell, Printer, RefreshCw, DollarSign, ShoppingBag, Clock, Power, MessageCircle, MapPin, Trash2, Plus, X, ShieldAlert, CheckCircle2 } from "lucide-react";
import QRCode from "qrcode";
import { API_BASE_URL, getAuthHeaders } from "../../services/api";
import { parsePrice, formatBRL } from "../CartDrawer";
import { useDialog } from "../ui/DialogProvider";

const MAPS_URL_REGEX = /https?:\/\/(?:www\.)?(?:google\.com\/maps|maps\.google\.com)\S+/i;
const BR_UF_CODES = "AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RO|RR|SC|SP|SE|TO";
const CITY_UF_REGEX = new RegExp(
  `(?:^|[,;\\-–|])\\s*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\\s'.]{1,40}?)\\s*[-–/,]\\s*(${BR_UF_CODES})\\b`,
  "gi"
);
const HAS_UF_REGEX = new RegExp(`[-–/,\\s](${BR_UF_CODES})\\b`, "i");

function normalizeSearchText(text) {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function extractCityStateHint(companyAddress) {
  const raw = String(companyAddress || "").trim();
  if (!raw) return "";
  let lastMatch = null;
  CITY_UF_REGEX.lastIndex = 0;
  let m;
  while ((m = CITY_UF_REGEX.exec(raw)) !== null) {
    lastMatch = m;
  }
  if (!lastMatch) return "";
  const city = lastMatch[1].trim();
  const uf = lastMatch[2].toUpperCase();
  if (!city || /^\d+$/.test(city)) return "";
  return `${city} - ${uf}`;
}

const PRINT_PRESETS = {
  normal: { label: "Normal", base: 14, items: 15, title: 19, total: 18, qr: 140 },
  large: { label: "Grande", base: 16, items: 18, title: 22, total: 21, qr: 165 },
  xlarge: { label: "Extra Grande", base: 19, items: 21, title: 25, total: 24, qr: 180 },
};

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function extractReceiptLocation(order, companyAddress = "") {
  const rawAddress = String(order.address || "").trim();
  const isPickup = String(order.delivery_type || "").toLowerCase().includes("retirada");
  if (!rawAddress) {
    return { cleanAddress: "", mapsUrl: "", hasExactGps: false };
  }
  const match = rawAddress.match(MAPS_URL_REGEX);
  const exactUrl = match ? match[0].replace(/[),.]+$/, "") : "";
  const cleanAddress = rawAddress
    .replace(MAPS_URL_REGEX, "")
    .replace(/\|\s*(?:GPS|Mapa|Maps)\s*:?/gi, "")
    .replace(/\(\s*\)/g, "")
    .replace(/\s{2,}/g, " ")
    .replace(/[|,-]\s*$/, "")
    .trim();

  if (exactUrl) {
    return { cleanAddress: cleanAddress || rawAddress, mapsUrl: exactUrl, hasExactGps: true };
  }
  if (!isPickup && cleanAddress) {
    const cityHint = extractCityStateHint(companyAddress);
    let searchQuery = cleanAddress;
    if (cityHint) {
      const cityName = cityHint.split(" - ")[0];
      const normAddr = normalizeSearchText(cleanAddress);
      const normCity = normalizeSearchText(cityName);
      if (!normAddr.includes(normCity) && !HAS_UF_REGEX.test(cleanAddress)) {
        searchQuery = `${cleanAddress}, ${cityHint}`;
      }
    }
    return {
      cleanAddress,
      mapsUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(searchQuery)}`,
      hasExactGps: false,
    };
  }
  return { cleanAddress, mapsUrl: "", hasExactGps: false };
}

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

async function printThermalReceipt(order, companyName, options = {}) {
  const paperWidth = options.paperWidth === "58mm" ? "58mm" : "80mm";
  const preset = PRINT_PRESETS[options.fontSize] || PRINT_PRESETS.large;
  const contentWidth = paperWidth === "58mm" ? "52mm" : "74mm";

  // Abre a janela sincronamente no clique para nunca ser bloqueada pelo bloqueador de pop-ups
  const win = window.open("", "_blank", "width=400,height=740");
  if (!win) {
    if (typeof options.onPopupBlocked === "function") {
      options.onPopupBlocked("Permita pop-ups no navegador para imprimir a comanda.");
    }
    return;
  }

  const { cleanAddress, mapsUrl, hasExactGps } = extractReceiptLocation(order, options.companyAddress || "");
  let qrDataUrl = "";
  if (mapsUrl) {
    try {
      qrDataUrl = await QRCode.toDataURL(mapsUrl, {
        width: paperWidth === "58mm" ? Math.min(preset.qr, 145) : preset.qr,
        margin: 1,
        errorCorrectionLevel: "M",
      });
    } catch (err) {
      console.warn("Falha ao gerar QR Code do GPS:", err);
    }
  }

  const dateStr = order.created_at
    ? new Date(order.created_at).toLocaleString("pt-BR")
    : new Date().toLocaleString("pt-BR");
  const channelLabel = order.source === "whatsapp" ? "PEDIDO ONLINE • WHATSAPP" : "PEDIDO ONLINE • SITE";

  win.document.write(`
    <!DOCTYPE html>
    <html lang="pt-BR">
      <head>
        <meta charset="utf-8" />
        <title>Comanda #${escapeHtml(order.id)}</title>
        <style>
          @page { size: ${paperWidth} auto; margin: 0; }
          * { box-sizing: border-box; }
          body {
            font-family: Arial, Helvetica, sans-serif;
            width: ${contentWidth};
            max-width: 100%;
            margin: 0 auto;
            padding: 3mm 2mm;
            font-size: ${preset.base}px;
            line-height: 1.35;
            color: #000;
            background: #fff;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .center { text-align: center; }
          .store { font-size: ${preset.title}px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.3px; }
          .badge {
            display: inline-block;
            margin: 4px 0 6px;
            padding: 3px 8px;
            border: 2px solid #000;
            font-size: ${Math.max(12, preset.base - 2)}px;
            font-weight: 900;
            letter-spacing: 0.4px;
          }
          .order-num { font-size: ${preset.title}px; font-weight: 900; margin: 2px 0; }
          .date { font-size: ${Math.max(12, preset.base - 2)}px; font-weight: 600; }
          .line { border-top: 2px dashed #000; margin: 8px 0; }
          .solid-line { border-top: 2px solid #000; margin: 8px 0; }
          .info p { margin: 3px 0; font-weight: 600; word-break: break-word; }
          .info strong { font-weight: 900; }
          .section-title { font-size: ${preset.base}px; font-weight: 900; text-transform: uppercase; margin-bottom: 4px; }
          .items {
            font-family: Arial, Helvetica, sans-serif;
            white-space: pre-wrap;
            margin: 0;
            font-size: ${preset.items}px;
            font-weight: 800;
            line-height: 1.45;
            word-break: break-word;
          }
          .total {
            font-size: ${preset.total}px;
            font-weight: 900;
            text-align: center;
            padding: 6px 0;
          }
          .qr-box {
            margin-top: 6px;
            padding: 8px 6px;
            border: 2px solid #000;
            text-align: center;
          }
          .qr-title { font-size: ${Math.max(13, preset.base - 1)}px; font-weight: 900; margin-bottom: 4px; }
          .qr-img { display: block; margin: 4px auto; width: ${paperWidth === "58mm" ? "135px" : `${preset.qr}px`}; height: auto; }
          .qr-sub { font-size: ${Math.max(11, preset.base - 3)}px; font-weight: 700; margin-top: 3px; }
        </style>
      </head>
      <body>
        <div class="center">
          <div class="store">${escapeHtml(companyName)}</div>
          <div class="badge">${channelLabel}</div>
          <div class="order-num">PEDIDO #${escapeHtml(order.id)}</div>
          <div class="date">${escapeHtml(dateStr)}</div>
        </div>
        <div class="solid-line"></div>
        <div class="info">
          <p><strong>Cliente:</strong> ${escapeHtml(order.customer_name)}</p>
          ${order.customer_phone ? `<p><strong>WhatsApp:</strong> ${escapeHtml(order.customer_phone)}</p>` : ""}
          <p><strong>Tipo:</strong> ${escapeHtml(String(order.delivery_type || "").toUpperCase())}</p>
          ${cleanAddress ? `<p><strong>End:</strong> ${escapeHtml(cleanAddress)}</p>` : ""}
          <p><strong>Pagamento:</strong> ${escapeHtml(order.payment_method)}</p>
        </div>
        <div class="line"></div>
        <div class="section-title">ITENS DO PEDIDO:</div>
        <pre class="items">${escapeHtml(order.items_text)}</pre>
        <div class="solid-line"></div>
        <div class="total">TOTAL: ${escapeHtml(order.total_display)}</div>
        ${
          qrDataUrl
            ? `<div class="qr-box">
                 <div class="qr-title">${hasExactGps ? "📍 ROTA GPS EXATA (MOTOBOY)" : "📍 ROTA NO MAPS (MOTOBOY)"}</div>
                 <img class="qr-img" src="${qrDataUrl}" alt="QR Code GPS" />
                 <div class="qr-sub">Aponte a câmera do celular para abrir a rota</div>
               </div>`
            : ""
        }
        <script>
          window.onload = function() {
            setTimeout(function() {
              window.focus();
              window.print();
              window.close();
            }, 180);
          };
        </script>
      </body>
    </html>
  `);
  win.document.close();
}

const STATUS_BADGE = {
  aguardando_pix: "bg-purple-100 text-purple-800 border border-purple-200",
  aguardando_confirmacao: "bg-amber-100 text-amber-900 border border-amber-300",
  descartado_seguranca: "bg-slate-200 text-slate-700 border border-slate-300",
  novo: "bg-amber-100 text-amber-800",
  em_preparo: "bg-blue-100 text-blue-800",
  concluido: "bg-emerald-100 text-emerald-800",
  cancelado: "bg-rose-100 text-rose-700",
};

const STATUS_LABEL = {
  aguardando_pix: "⏳ Aguardando Pix",
  aguardando_confirmacao: "🛡️ Aguardando Zap",
  descartado_seguranca: "🚫 Descartado (Segurança)",
  novo: "Novo",
  em_preparo: "Em Preparo",
  concluido: "Concluído",
  cancelado: "Cancelado",
};

const SECURITY_HOLD_STATUSES = new Set(["aguardando_confirmacao", "descartado_seguranca"]);

export default function OrdersTab({ companies, defaultSlug, role, syncTick = 0 }) {
  const [selectedSlug, setSelectedSlug] = useState(defaultSlug || companies[0]?.slug || "");
  const [orders, setOrders] = useState([]);
  const [alertsEnabled, setAlertsEnabled] = useState(
    () => localStorage.getItem("omnisite_orders_alerts") === "true"
  );
  const [autoPrint, setAutoPrint] = useState(
    () => localStorage.getItem("omnisite_orders_autoprint") === "true"
  );
  const [paperWidth, setPaperWidth] = useState(() => localStorage.getItem("omnisite_print_paper") || "80mm");
  const [printFontSize, setPrintFontSize] = useState(() => localStorage.getItem("omnisite_print_size") || "large");
  const [isStoreOpen, setIsStoreOpen] = useState(true);
  const dialog = useDialog();
  const notifyPopupBlocked = (msg) =>
    dialog.toast({ title: "Pop-up bloqueado", message: msg, tone: "warning" });
  const [autoHoursEnabled, setAutoHoursEnabled] = useState(false);
  const [effectiveIsOpen, setEffectiveIsOpen] = useState(true);
  const [autoHoursNote, setAutoHoursNote] = useState("");
  const [togglingOpen, setTogglingOpen] = useState(false);
  const [deliveryTimeMode, setDeliveryTimeMode] = useState("");
  const [savingTime, setSavingTime] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [companyServices, setCompanyServices] = useState([]);
  const [companyAddress, setCompanyAddress] = useState("");
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);
  const [quickServiceKey, setQuickServiceKey] = useState("");
  const [manualPrintNow, setManualPrintNow] = useState(true);
  const [manualForm, setManualForm] = useState({
    customer_name: "",
    customer_phone: "",
    source: "whatsapp",
    delivery_type: "Entrega",
    address: "",
    payment_method: "Pix",
    items_text: "",
    total_display: "",
  });
  const lastOrderIdRef = useRef(null);
  const seenConfirmedIdsRef = useRef(null);

  const selectedCompanyObj = companies.find((c) => c.slug === selectedSlug);
  const currentCompanyName = selectedCompanyObj?.name || selectedSlug || "Empresa";
  const currentCompanyAddress = companyAddress || selectedCompanyObj?.address || "";

  const prefsRef = useRef({
    alertsEnabled,
    autoPrint,
    paperWidth,
    printFontSize,
    companyName: currentCompanyName,
    companyAddress: currentCompanyAddress,
  });
  prefsRef.current = {
    alertsEnabled,
    autoPrint,
    paperWidth,
    printFontSize,
    companyName: currentCompanyName,
    companyAddress: currentCompanyAddress,
  };

  function toggleAutoPrint() {
    setAutoPrint((prev) => {
      const next = !prev;
      localStorage.setItem("omnisite_orders_autoprint", String(next));
      return next;
    });
  }

  function updatePaperWidth(val) {
    setPaperWidth(val);
    localStorage.setItem("omnisite_print_paper", val);
  }

  function updatePrintFontSize(val) {
    setPrintFontSize(val);
    localStorage.setItem("omnisite_print_size", val);
  }

  useEffect(() => {
    if (!selectedSlug) {
      const fallback = defaultSlug || companies[0]?.slug || "";
      if (fallback) setSelectedSlug(fallback);
    }
  }, [companies, defaultSlug, selectedSlug]);

  useEffect(() => {
    if (!selectedSlug) return;
    fetch(`${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) {
          setIsStoreOpen(data.is_open !== false);
          setAutoHoursEnabled(Boolean(data.auto_hours_enabled));
          setEffectiveIsOpen(data.effective_is_open !== undefined ? Boolean(data.effective_is_open) : data.is_open !== false);
          setAutoHoursNote(data.auto_hours_status_note || "");
          setDeliveryTimeMode(data.delivery_time_estimate || "");
          setCompanyServices(Array.isArray(data.services) ? data.services : []);
          setCompanyAddress(data.address || "");
        }
      })
      .catch(() => {});
  }, [selectedSlug, syncTick]);

  // Escuta comandos ao vivo da Ayla (Auto-Imprimir e Som/Notificações) para virar os botões na tela em tempo real!
  useEffect(() => {
    function handleAylaUiAction(evt) {
      const detail = evt?.detail || {};
      if (typeof detail.auto_print === "boolean") {
        setAutoPrint(detail.auto_print);
        localStorage.setItem("omnisite_orders_autoprint", String(detail.auto_print));
      }
      if (typeof detail.sound_alerts === "boolean") {
        if (detail.sound_alerts) {
          playBeep();
          if ("Notification" in window && Notification.permission !== "granted") {
            Notification.requestPermission().catch(() => {});
          }
        }
        setAlertsEnabled(detail.sound_alerts);
        localStorage.setItem("omnisite_orders_alerts", String(detail.sound_alerts));
      }
    }
    window.addEventListener("cibercosmos:ayla-ui-action", handleAylaUiAction);
    return () => window.removeEventListener("cibercosmos:ayla-ui-action", handleAylaUiAction);
  }, []);

  async function updateDeliveryTimeMode(nextMode) {
    if (!selectedSlug || savingTime) return;
    setDeliveryTimeMode(nextMode);
    setSavingTime(true);
    try {
      const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({ delivery_time_estimate: nextMode }),
      });
      if (res.ok) {
        const updated = await res.json();
        setDeliveryTimeMode(updated.delivery_time_estimate || "");
      }
    } finally {
      setSavingTime(false);
    }
  }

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
        setAutoHoursEnabled(Boolean(updated.auto_hours_enabled));
        setEffectiveIsOpen(
          updated.effective_is_open !== undefined ? Boolean(updated.effective_is_open) : updated.is_open !== false
        );
        setAutoHoursNote(updated.auto_hours_status_note || "");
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

    // Auto-Imprimir blindado: SÓ toca alarme e imprime pedidos que realmente entraram em 'novo'
    // (nunca imprime aguardando_pix, aguardando_confirmacao ou descartado_seguranca — mas imprime na hora em que o cliente responde SIM no WhatsApp!)
    const confirmedNewOrders = list.filter((o) => o.status === "novo");
    if (seenConfirmedIdsRef.current === null) {
      seenConfirmedIdsRef.current = new Set(confirmedNewOrders.map((o) => o.id));
    } else if (checkAlert) {
      const freshlyConfirmed = confirmedNewOrders.filter((o) => !seenConfirmedIdsRef.current.has(o.id));
      if (freshlyConfirmed.length > 0) {
        const {
          alertsEnabled: alertOn,
          autoPrint: printOn,
          paperWidth: pw,
          printFontSize: fs,
          companyName: cname,
          companyAddress: caddr,
        } = prefsRef.current;
        for (const ord of freshlyConfirmed) {
          seenConfirmedIdsRef.current.add(ord.id);
          if (alertOn) {
            playBeep();
            showDesktopNotification(ord);
          }
          if (printOn) {
            printThermalReceipt(ord, cname, {
              paperWidth: pw,
              fontSize: fs,
              companyAddress: caddr,
              onPopupBlocked: notifyPopupBlocked,
            });
          }
        }
      }
    } else {
      for (const ord of confirmedNewOrders) {
        seenConfirmedIdsRef.current.add(ord.id);
      }
    }

    if (list.length > 0) {
      lastOrderIdRef.current = list[0].id;
    } else if (lastOrderIdRef.current === null) {
      lastOrderIdRef.current = 0;
    }
    setOrders(list);
  }

  useEffect(() => {
    lastOrderIdRef.current = null;
    seenConfirmedIdsRef.current = null;
    fetchOrders(false);
    const timer = setInterval(() => fetchOrders(true), 5000);
    return () => clearInterval(timer);
  }, [selectedSlug]);

  async function toggleAlerts() {
    if (alertsEnabled) {
      setAlertsEnabled(false);
      localStorage.setItem("omnisite_orders_alerts", "false");
      return;
    }
    playBeep();
    if ("Notification" in window && Notification.permission !== "granted") {
      await Notification.requestPermission();
    }
    setAlertsEnabled(true);
    localStorage.setItem("omnisite_orders_alerts", "true");
  }

  async function updateStatus(orderId, status) {
    await fetch(`${API_BASE_URL}/orders/${orderId}/status`, {
      method: "PUT",
      headers: getAuthHeaders(),
      body: JSON.stringify({ status }),
    });
    fetchOrders(false);
  }

  async function deleteOrder(order) {
    const confirmed = await dialog.confirm({
      title: `Excluir Pedido #${order.id}?`,
      message: `Tem certeza que deseja excluir permanentemente a comanda de ${order.customer_name}?`,
      detail: "Este pedido também será removido dos relatórios financeiros e esta ação não pode ser desfeita.",
      confirmText: "Excluir comanda",
      cancelText: "Manter pedido",
      tone: "danger",
    });
    if (!confirmed) return;
    const res = await fetch(`${API_BASE_URL}/orders/${order.id}`, {
      method: "DELETE",
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      fetchOrders(false);
      dialog.toast({ title: "Comanda excluída", message: `Pedido #${order.id} removido com sucesso.`, tone: "success" });
    } else {
      dialog.toast({ title: "Erro ao excluir", message: "Não foi possível excluir a comanda.", tone: "error" });
    }
  }

  const quickMenuOptions = (() => {
    const opts = [];
    for (const s of companyServices) {
      if (s.is_available === false) continue;
      if (Array.isArray(s.options) && s.options.length > 0) {
        for (const o of s.options) {
          opts.push({
            key: `${s.id}::${o.name}`,
            label: `${s.title} (${o.name})${o.price ? ` — ${o.price}` : ""}`,
            line: `• 1x ${s.title} (${o.name})${o.price ? ` (${o.price})` : ""}`,
            price: parsePrice(o.price),
          });
        }
      } else {
        opts.push({
          key: `${s.id}`,
          label: `${s.title}${s.price ? ` — ${s.price}` : ""}`,
          line: `• 1x ${s.title}${s.price ? ` (${s.price})` : ""}`,
          price: parsePrice(s.price),
        });
      }
    }
    return opts;
  })();

  function handleAddQuickItem() {
    const found = quickMenuOptions.find((o) => o.key === quickServiceKey);
    if (!found) return;
    setManualForm((prev) => {
      const nextItems = prev.items_text ? `${prev.items_text.trim()}\n${found.line}` : found.line;
      const currentTotal = parsePrice(prev.total_display);
      const nextTotal = found.price > 0 ? formatBRL(currentTotal + found.price) : prev.total_display;
      return { ...prev, items_text: nextItems, total_display: nextTotal };
    });
  }

  async function handleCreateManualOrder(e) {
    e.preventDefault();
    if (!selectedSlug || manualSaving) return;
    setManualSaving(true);
    try {
      const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}/orders/manual`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify(manualForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        dialog.toast({
          title: "Erro no pedido manual",
          message: data.detail || "Não foi possível lançar o pedido manual.",
          tone: "error",
        });
        return;
      }
      // Atualiza refs para evitar impressão dupla caso Auto-Imprimir também esteja ligado
      lastOrderIdRef.current = data.id;
      if (seenConfirmedIdsRef.current) seenConfirmedIdsRef.current.add(data.id);
      setManualModalOpen(false);
      setManualForm({
        customer_name: "",
        customer_phone: "",
        source: "whatsapp",
        delivery_type: "Entrega",
        address: "",
        payment_method: "Pix",
        items_text: "",
        total_display: "",
      });
      await fetchOrders(false);
      if (manualPrintNow || autoPrint) {
        printThermalReceipt(data, currentCompanyName, {
          paperWidth,
          fontSize: printFontSize,
          companyAddress: currentCompanyAddress,
          onPopupBlocked: notifyPopupBlocked,
        });
      }
    } finally {
      setManualSaving(false);
    }
  }

  const operationalOrders = orders.filter((o) => !SECURITY_HOLD_STATUSES.has(o.status));
  const securityOrders = orders.filter((o) => SECURITY_HOLD_STATUSES.has(o.status));
  const waitingConfirmCount = orders.filter((o) => o.status === "aguardando_confirmacao").length;
  const completedCount = operationalOrders.filter((o) => o.status === "concluido").length;
  const cancelledCount = operationalOrders.filter((o) => o.status === "cancelado").length;
  const filteredOrders =
    statusFilter === "security"
      ? securityOrders
      : operationalOrders.filter((o) => {
          if (statusFilter === "open") {
            return o.status === "novo" || o.status === "em_preparo" || o.status === "aguardando_pix";
          }
          if (statusFilter === "concluido") return o.status === "concluido";
          if (statusFilter === "cancelado") return o.status === "cancelado";
          return true;
        });

  const todayStr = new Date().toLocaleDateString("pt-BR");
  const todayOrders = operationalOrders.filter(
    (o) => new Date(o.created_at).toLocaleDateString("pt-BR") === todayStr && o.status !== "cancelado"
  );
  const todayRevenue = todayOrders.reduce((acc, o) => acc + parsePrice(o.total_display), 0);
  const openOrdersCount = operationalOrders.filter(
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
            type="button"
            onClick={() => setManualModalOpen(true)}
            className="px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white shadow transition cursor-pointer"
            title="Lança um pedido manual (WhatsApp atendido por humano, telefone ou balcão) direto no painel e na impressora"
          >
            <Plus className="w-4 h-4" /> Pedido Manual
          </button>

          <button
            onClick={toggleStoreOpen}
            disabled={togglingOpen}
            className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-2 transition cursor-pointer border ${
              !isStoreOpen
                ? "bg-rose-100 hover:bg-rose-200 text-rose-800 border-rose-300"
                : autoHoursEnabled && !effectiveIsOpen
                ? "bg-amber-100 hover:bg-amber-200 text-amber-900 border-amber-300"
                : "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-700 shadow-xs"
            }`}
            title={
              autoHoursEnabled
                ? `${autoHoursNote || "Horário automático ativo"} • Clique para pausar/liberar manualmente`
                : "Abre ou fecha a loja imediatamente no site e no WhatsApp IA"
            }
          >
            <Power className="w-4 h-4" />
            {!isStoreOpen
              ? "Loja FECHADA (Manual)"
              : autoHoursEnabled
              ? effectiveIsOpen
                ? "⏰ Auto: ABERTA"
                : "⏰ Auto: FECHADA"
              : "Loja ABERTA"}
          </button>

          <select
            value={deliveryTimeMode}
            disabled={savingTime}
            onChange={(e) => updateDeliveryTimeMode(e.target.value)}
            className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer outline-none ${
              deliveryTimeMode
                ? "bg-amber-50 border-amber-300 text-amber-800"
                : "bg-slate-50 border-slate-300 text-slate-600"
            }`}
            title="Define o prazo estimado de entrega em tempo real para o Site e a IA do WhatsApp (ou Desativado para informar o prazo padrão min–máx)"
          >
            <option value="">⏱️ Prazo: Desativado (padrão min–máx)</option>
            <option value="auto">⚡ Prazo: Automático (pela fila)</option>
            <option value="20 a 40 min">🟢 Prazo: 20 a 40 min</option>
            <option value="40 a 60 min">🟡 Prazo: 40 a 60 min</option>
            <option value="60 a 90 min">🟠 Prazo: 60 a 90 min</option>
            <option value="90 a 120 min">🔴 Prazo: 90 a 120 min</option>
          </select>

          <button
            onClick={toggleAlerts}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
              alertsEnabled
                ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                : "bg-amber-500 hover:bg-amber-600 text-white shadow"
            }`}
          >
            <Bell className="w-4 h-4" />
            {alertsEnabled ? "Som & Notificações: LIGADO" : "Ativar Som & Notificações PC"}
          </button>

          <button
            onClick={toggleAutoPrint}
            className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
              autoPrint
                ? "bg-blue-100 text-blue-800 border border-blue-200"
                : "bg-slate-100 hover:bg-slate-200 text-slate-700"
            }`}
            title="Imprime automaticamente assim que chegar um pedido novo (mesmo em outra aba do painel)"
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

        {/* Barra de Configuração da Impressora Térmica do Bar */}
        <div className="w-full pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-bold text-slate-600 flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5 text-slate-500" /> Impressora Térmica (Comanda Única):
            </span>
            <label className="flex items-center gap-1.5 text-slate-600 font-semibold">
              Papel:
              <select
                value={paperWidth}
                onChange={(e) => updatePaperWidth(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-bold text-slate-800"
              >
                <option value="80mm">80mm (padrão)</option>
                <option value="58mm">58mm (estreito)</option>
              </select>
            </label>
            <label className="flex items-center gap-1.5 text-slate-600 font-semibold">
              Letra:
              <select
                value={printFontSize}
                onChange={(e) => updatePrintFontSize(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-bold text-slate-800"
              >
                <option value="normal">Normal</option>
                <option value="large">Grande (recomendado)</option>
                <option value="xlarge">Extra Grande</option>
              </select>
            </label>
          </div>
          <button
            type="button"
            onClick={() =>
              printThermalReceipt(
                {
                  id: "TESTE",
                  source: "whatsapp",
                  customer_name: "Cliente Teste (Impressora do Bar)",
                  customer_phone: "(65) 99999-0000",
                  delivery_type: "Entrega",
                  address: "Av. Marechal Rondon, 100 - Jd. Bela Vista | GPS: https://maps.google.com/?q=-15.6014,-56.0979",
                  payment_method: "Pix",
                  items_text: "• 1x Picanha Completo\n• 1x Medalhão Frango c/ Bacon Simples\n• 1x Coca-Cola 2L",
                  total_display: "R$ 115,00",
                  created_at: new Date().toISOString(),
                },
                currentCompanyName,
                { paperWidth, fontSize: printFontSize, companyAddress: currentCompanyAddress }
              )
            }
            className="px-3.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold flex items-center gap-1.5 cursor-pointer"
            title="Imprime uma comanda de teste com QR Code GPS para escolher e calibrar a impressora do bar"
          >
            <Printer className="w-3.5 h-3.5" /> Testar Impressão / Escolher Impressora
          </button>
        </div>
      </div>

      {/* Abas rápidas de filtro de pedidos */}
      {orders.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "all", label: "Todos", count: operationalOrders.length },
            { id: "open", label: "Em Aberto", count: openOrdersCount },
            { id: "concluido", label: "Concluídos", count: completedCount },
            { id: "cancelado", label: "Cancelados", count: cancelledCount },
            {
              id: "security",
              label: waitingConfirmCount > 0 ? "🛡️ Quarentena / Descartados" : "🛡️ Segurança / Descartados",
              count: securityOrders.length,
              isSecurity: true,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer border ${
                statusFilter === tab.id
                  ? tab.isSecurity
                    ? "bg-amber-600 text-white border-amber-600"
                    : "bg-slate-900 text-white border-slate-900"
                  : tab.isSecurity && tab.count > 0
                  ? "bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              {tab.label} ({tab.count})
            </button>
          ))}
        </div>
      )}

      {statusFilter === "security" && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <strong>Área de Auditoria Anti-Trote:</strong> pedidos barrados aguardando confirmação <strong>"SIM"</strong> no WhatsApp ou descartados automaticamente após 15 min ficam guardados aqui — <strong>não entram na fila da cozinha, não imprimem sozinhos e não alteram seu faturamento</strong>. Se o cliente ligar confirmando, basta clicar em <strong>Aprovar p/ Cozinha</strong>!
          </p>
        </div>
      )}

      {filteredOrders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 text-sm">
          {orders.length === 0
            ? "Nenhum pedido recebido ainda para esta empresa."
            : "Nenhum pedido encontrado neste filtro."}
        </div>
      ) : (
        <div className="grid gap-4">
          {filteredOrders.map((o) => (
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
                {o.security_note && (
                  <p
                    className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                      o.status === "descartado_seguranca"
                        ? "bg-rose-50 text-rose-800 border-rose-200"
                        : o.status === "aguardando_confirmacao"
                        ? "bg-amber-50 text-amber-900 border-amber-200"
                        : "bg-emerald-50 text-emerald-800 border-emerald-200"
                    }`}
                  >
                    {o.security_note}
                  </p>
                )}
                {o.address && (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-xs text-slate-500">📍 {o.address}</p>
                    {(() => {
                      const loc = extractReceiptLocation(o, currentCompanyAddress);
                      if (!loc.mapsUrl) return null;
                      return (
                        <a
                          href={loc.mapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold"
                        >
                          <MapPin className="w-3 h-3" /> {loc.hasExactGps ? "Abrir GPS no Maps" : "Abrir Rota no Maps"}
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
                  onClick={() =>
                    printThermalReceipt(o, currentCompanyName, {
                      paperWidth,
                      fontSize: printFontSize,
                      companyAddress: currentCompanyAddress,
                      onPopupBlocked: notifyPopupBlocked,
                    })
                  }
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
                <div className="flex flex-wrap gap-1.5">
                  {SECURITY_HOLD_STATUSES.has(o.status) ? (
                    <button
                      onClick={() => updateStatus(o.id, "novo")}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer shadow-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Aprovar p/ Cozinha
                    </button>
                  ) : (
                    <>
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
                    </>
                  )}
                  <button
                    onClick={() => deleteOrder(o)}
                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-500 hover:bg-rose-600 hover:text-white text-xs font-semibold flex items-center gap-1 transition cursor-pointer"
                    title="Excluir comanda permanentemente"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Excluir
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal de Pedido Manual */}
      {manualModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[92vh] overflow-y-auto">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Novo Pedido Manual</h3>
                <p className="text-xs text-slate-500">
                  Envia direto pro painel, entra nos relatórios e imprime na térmica do bar.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateManualOrder} className="p-6 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Nome do Cliente *</label>
                  <input
                    required
                    value={manualForm.customer_name}
                    onChange={(e) => setManualForm({ ...manualForm, customer_name: e.target.value })}
                    placeholder="Ex: Maria Silva"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">WhatsApp (opcional)</label>
                  <input
                    value={manualForm.customer_phone}
                    onChange={(e) => setManualForm({ ...manualForm, customer_phone: e.target.value })}
                    placeholder="Ex: (65) 99999-0000"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Origem</label>
                  <select
                    value={manualForm.source}
                    onChange={(e) => setManualForm({ ...manualForm, source: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                  >
                    <option value="whatsapp">📱 WhatsApp</option>
                    <option value="balcao">🏪 Balcão / Fone</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Tipo</label>
                  <select
                    value={manualForm.delivery_type}
                    onChange={(e) => setManualForm({ ...manualForm, delivery_type: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                  >
                    <option value="Entrega">🛵 Entrega</option>
                    <option value="Retirada">🏃 Retirada</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Pagamento</label>
                  <select
                    value={manualForm.payment_method}
                    onChange={(e) => setManualForm({ ...manualForm, payment_method: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                  >
                    <option value="Pix">Pix</option>
                    <option value="Cartão">Cartão</option>
                    <option value="Dinheiro">Dinheiro</option>
                    <option value="Dinheiro (precisa troco)">Dinheiro (c/ troco)</option>
                  </select>
                </div>
              </div>

              {manualForm.delivery_type === "Entrega" && (
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Endereço completo (ou link GPS do Maps)
                  </label>
                  <input
                    value={manualForm.address}
                    onChange={(e) => setManualForm({ ...manualForm, address: e.target.value })}
                    placeholder="Ex: Rua das Flores, 120 - Centro (ou cole link GPS)"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                  />
                </div>
              )}

              {quickMenuOptions.length > 0 && (
                <div className="bg-slate-50 rounded-xl border border-slate-200 p-3 space-y-2">
                  <label className="block text-[11px] font-bold uppercase text-slate-500">
                    Adicionar rápido do cardápio (opcional)
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={quickServiceKey}
                      onChange={(e) => setQuickServiceKey(e.target.value)}
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white outline-none"
                    >
                      <option value="">Selecione um item...</option>
                      {quickMenuOptions.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAddQuickItem}
                      className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                    >
                      + Add
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Itens do Pedido *</label>
                <textarea
                  required
                  rows={4}
                  value={manualForm.items_text}
                  onChange={(e) => setManualForm({ ...manualForm, items_text: e.target.value })}
                  placeholder={"• 1x Picanha (Completo) (R$ 70,00)\n• 1x Coca-Cola 2L (R$ 15,00)\n• Taxa de entrega: R$ 8,00"}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">Total do Pedido</label>
                  <input
                    value={manualForm.total_display}
                    onChange={(e) => setManualForm({ ...manualForm, total_display: e.target.value })}
                    placeholder="Ex: R$ 93,00"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold outline-none"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-700 pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={manualPrintNow}
                    onChange={(e) => setManualPrintNow(e.target.checked)}
                    className="w-4 h-4 accent-blue-600"
                  />
                  🖨️ Imprimir comanda agora
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setManualModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={manualSaving}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold shadow cursor-pointer disabled:opacity-60"
                >
                  {manualSaving ? "Lançando..." : "🚀 Lançar Pedido no Painel"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
