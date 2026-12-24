import { useState } from "react";
import { ShoppingCart, X, Plus, Minus, Trash2, MessageCircle, Tag, Copy, Check, ShieldCheck, MapPin } from "lucide-react";
import { API_BASE_URL } from "../services/api";

export function parsePrice(priceStr) {
  if (!priceStr) return 0;
  let normalized = String(priceStr).replace(/(\d):(\d{2})\b/g, "$1,$2");
  let cleaned = normalized.replace(/[^\d.,]/g, "");
  if (!cleaned) return 0;

  if (cleaned.includes(",") && cleaned.includes(".")) {
    if (cleaned.lastIndexOf(",") > cleaned.lastIndexOf(".")) {
      cleaned = cleaned.replace(/\./g, "").replace(",", ".");
    } else {
      cleaned = cleaned.replace(/,/g, "");
    }
  } else if (cleaned.includes(",")) {
    cleaned = cleaned.replace(",", ".");
  } else if (cleaned.includes(".")) {
    const afterDot = cleaned.split(".").pop();
    if (afterDot.length === 3) {
      cleaned = cleaned.replace(/\./g, "");
    }
  }

  const val = parseFloat(cleaned);
  return Number.isNaN(val) ? 0 : val;
}

export function formatBRL(value) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

export function formatDisplayPrice(priceStr) {
  if (!priceStr) return "";
  const raw = String(priceStr).trim();
  // Só formata automaticamente se parecer um valor numérico/monetário puro (ex: "13:00", "20,00", "R$ 15")
  if (/^(?:R\$\s*)?\d+(?:[.,:]\d{1,2})?$/.test(raw)) {
    const val = parsePrice(raw);
    if (val > 0) return formatBRL(val);
  }
  return raw;
}

export default function CartDrawer({
  cart,
  onUpdateQty,
  onUpdateNote,
  onClear,
  slug,
  companyName,
  phone,
  orderChannel = "both",
  pixKey = "",
  requirePrepaidPix = false,
  webOrderSecurityMode = "none",
  storeOpen = true,
  closedMessage = "",
  deliveryFeeMode = "none",
  deliveryFeeFixed = "",
  deliveryZones = [],
  hasActiveCoupons = false,
  themeBg,
  themeBgStyle = {},
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryType, setDeliveryType] = useState("Entrega");
  const [selectedZoneName, setSelectedZoneName] = useState("");
  const [address, setAddress] = useState("");
  const [gpsLink, setGpsLink] = useState("");
  const [locating, setLocating] = useState(false);
  const [geoHint, setGeoHint] = useState("");
  const [payment, setPayment] = useState("Pix");
  const [cashChangeFor, setCashChangeFor] = useState("");
  const [orderNotes, setOrderNotes] = useState("");
  const [pixCopied, setPixCopied] = useState(false);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponFeedback, setCouponFeedback] = useState("");
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [lastOrderMsg, setLastOrderMsg] = useState("");
  const [lastOrderTotal, setLastOrderTotal] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const isWhatsAppOnly = orderChannel === "whatsapp";
  const enforcePrepaidPix =
    !isWhatsAppOnly && (webOrderSecurityMode === "prepaid_pix" || requirePrepaidPix);
  const effectivePayment = enforcePrepaidPix
    ? "Pix (Antecipado)"
    : payment === "Dinheiro" && cashChangeFor.trim()
    ? `Dinheiro (Troco p/ ${cashChangeFor.trim()})`
    : payment;

  function copyPixKey() {
    if (!pixKey) return;
    navigator.clipboard?.writeText(pixKey).then(() => {
      setPixCopied(true);
      setTimeout(() => setPixCopied(false), 2500);
    });
  }

  function handleUseMyLocation() {
    if (!navigator.geolocation) {
      setGeoHint("Seu navegador não suporta localização GPS.");
      return;
    }
    setLocating(true);
    setGeoHint("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        try {
          const res = await fetch(`${API_BASE_URL}/geo/reverse?lat=${lat}&lng=${lng}`);
          const data = res.ok ? await res.json() : null;
          const mapsUrl = data?.maps_url || `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
          setGpsLink(mapsUrl);

          if (data?.formatted) {
            setAddress(data.formatted);
          } else if (data?.road) {
            setAddress(data.road);
          }

          // Se a loja usa taxa por bairro, tenta selecionar automaticamente o bairro detectado
          if (deliveryFeeMode === "neighborhood" && data?.neighborhood && validZones.length > 0) {
            const norm = (s) =>
              String(s || "")
                .toLowerCase()
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "");
            const detected = norm(data.neighborhood);
            const matched = validZones.find(
              (z) => norm(z.name).includes(detected) || detected.includes(norm(z.name))
            );
            if (matched) setSelectedZoneName(matched.name);
          }

          setGeoHint("📍 Localização capturada! Confira ou complete o número da casa, apto ou quarto de hotel.");
        } catch {
          setGpsLink(`https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`);
          setGeoHint("📍 GPS capturado! Digite apenas sua rua, número ou ponto de referência.");
        } finally {
          setLocating(false);
        }
      },
      () => {
        setGeoHint("Não foi possível acessar o GPS. Permita a localização no navegador ou digite seu endereço.");
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  const validZones = Array.isArray(deliveryZones)
    ? deliveryZones.filter((z) => z && z.name && z.name.trim())
    : [];
  const selectedZone = validZones.find((z) => z.name === selectedZoneName) || null;

  const totalItems = cart.reduce((acc, item) => acc + item.qty, 0);
  const subtotalValue = cart.reduce((acc, item) => acc + parsePrice(item.price) * item.qty, 0);

  let discountValue = 0;
  if (appliedCoupon && appliedCoupon.valid) {
    if (appliedCoupon.discount_type === "percent") {
      discountValue = Math.round(subtotalValue * (Math.min(appliedCoupon.value, 100) / 100) * 100) / 100;
    } else {
      discountValue = Math.min(subtotalValue, appliedCoupon.value);
    }
  }

  let deliveryFeeValue = 0;
  let deliveryFeeLabel = "";
  if (deliveryType === "Entrega") {
    if (deliveryFeeMode === "fixed" && deliveryFeeFixed) {
      deliveryFeeValue = parsePrice(deliveryFeeFixed);
      deliveryFeeLabel = deliveryFeeValue > 0 ? formatBRL(deliveryFeeValue) : formatDisplayPrice(deliveryFeeFixed);
    } else if (deliveryFeeMode === "neighborhood" && selectedZone) {
      deliveryFeeValue = parsePrice(selectedZone.fee);
      deliveryFeeLabel = deliveryFeeValue > 0 ? formatBRL(deliveryFeeValue) : (selectedZone.fee || "Grátis");
    }
  }
  const totalValue = Math.max(0, subtotalValue - discountValue + deliveryFeeValue);

  async function handleApplyCoupon() {
    if (!couponInput.trim()) return;
    setCheckingCoupon(true);
    setCouponFeedback("");
    try {
      const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(slug)}/coupons/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code: couponInput.trim(), subtotal: subtotalValue }),
      });
      const data = await res.json();
      if (data.valid) {
        setAppliedCoupon(data);
        setCouponFeedback(data.message);
      } else {
        setAppliedCoupon(null);
        setCouponFeedback(data.message || "Cupom inválido.");
      }
    } catch {
      setCouponFeedback("Erro ao validar cupom.");
    } finally {
      setCheckingCoupon(false);
    }
  }

  if (totalItems === 0 && !isOpen) return null;

  async function handleCheckout(e) {
    e.preventDefault();
    if (!storeOpen) {
      setErrorMsg(closedMessage || "Esta loja está fechada para pedidos no momento.");
      return;
    }
    setSubmitting(true);
    setLastOrderMsg("");
    setErrorMsg("");

    const itemsLines = cart
      .map((i) => {
        const base = `• ${i.qty}x ${i.title}${i.price ? ` (${formatDisplayPrice(i.price)})` : ""}`;
        const noteTrim = String(i.note || "").trim();
        return noteTrim ? `${base}\n   ↳ Obs: ${noteTrim}` : base;
      })
      .join("\n");
    const extraLines = [];
    if (deliveryType === "Entrega" && deliveryFeeLabel) {
      extraLines.push(`• Taxa de entrega${selectedZone ? ` (${selectedZone.name})` : ""}: ${deliveryFeeLabel}`);
    }
    if (appliedCoupon && discountValue > 0) {
      extraLines.push(`• Cupom ${appliedCoupon.code}: -${formatBRL(discountValue)}`);
    }
    if (orderNotes.trim()) {
      extraLines.push(`• Obs geral: ${orderNotes.trim()}`);
    }
    const itemsWithFee = extraLines.length ? `${itemsLines}\n${extraLines.join("\n")}` : itemsLines;
    const baseAddress =
      deliveryType === "Entrega"
        ? selectedZone
          ? `${address.trim()} — Bairro: ${selectedZone.name}`
          : address.trim()
        : "";
    const finalAddress =
      deliveryType === "Entrega" && baseAddress
        ? gpsLink
          ? `${baseAddress} | GPS: ${gpsLink}`
          : baseAddress
        : "";
    const totalFormatted = totalValue > 0 ? formatBRL(totalValue) : "A combinar";

    // 1. Salva no banco / Painel ao Vivo se o canal for 'live' ou 'both'
    let orderId = "";
    let savedStatus = "novo";
    if (orderChannel === "live" || orderChannel === "both") {
      try {
        const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(slug)}/orders`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            customer_name: customerName.trim(),
            customer_phone: customerPhone.replace(/\D/g, ""),
            delivery_type: deliveryType,
            address: finalAddress,
            payment_method: effectivePayment,
            items_text: itemsWithFee,
            total_display: totalFormatted,
          }),
        });
        if (res.ok) {
          const saved = await res.json();
          orderId = `#${saved.id}`;
          savedStatus = saved.status || "novo";
        } else {
          const errData = await res.json().catch(() => ({}));
          setErrorMsg(errData.detail || "Não foi possível enviar o pedido agora.");
          setSubmitting(false);
          return;
        }
      } catch (err) {
        console.error("Erro ao registrar pedido no painel:", err);
      }
    }

    // 2. Abre o WhatsApp se o canal for 'whatsapp' ou 'both' (quando NÃO está aguardando confirmação automática do Escudo)
    const cleanStorePhone = (phone || "").replace(/\D/g, "");
    const storeWaNumber = cleanStorePhone.startsWith("55") ? cleanStorePhone : `55${cleanStorePhone}`;
    if ((orderChannel === "whatsapp" || orderChannel === "both") && cleanStorePhone && savedStatus !== "aguardando_confirmacao") {
      const msg = [
        isWhatsAppOnly
          ? `Olá! Pode confirmar meu pedido na *${companyName}*:`
          : `🛒 *Novo Pedido ${orderId} - ${companyName}*`,
        `👤 *Cliente:* ${customerName}`,
        customerPhone ? `📱 *WhatsApp:* ${customerPhone}` : "",
        ``,
        `*Itens:*`,
        itemsWithFee,
        ``,
        totalValue > 0 ? `💰 *Total estimado:* ${totalFormatted}` : "",
        `🚚 *Tipo:* ${deliveryType}`,
        finalAddress ? `📍 *Endereço:* ${finalAddress}` : "",
        `💳 *Pagamento:* ${effectivePayment}`,
        enforcePrepaidPix ? `\n📎 *Vou enviar o comprovante do Pix logo abaixo!*` : "",
      ]
        .filter(Boolean)
        .join("\n");

      window.open(`https://wa.me/${storeWaNumber}?text=${encodeURIComponent(msg)}`, "_blank");
    }

    setLastOrderTotal(totalFormatted);
    if (isWhatsAppOnly) {
      setLastOrderMsg(
        "✅ WhatsApp aberto! Clique em ENVIAR na conversa do WhatsApp para nossa equipe/IA confirmar seu pedido."
      );
    } else if (savedStatus === "aguardando_confirmacao") {
      setLastOrderMsg(
        `🛡️ Pedido ${orderId} recebido! Enviamos uma mensagem de confirmação no seu WhatsApp — responda SIM lá em até 15 minutos para mandarmos direto pra cozinha!`
      );
    } else if (enforcePrepaidPix) {
      setLastOrderMsg(
        `⏳ Pedido ${orderId} registrado como Aguardando Pix! Faça o Pix de ${totalFormatted} usando a chave abaixo para iniciarmos o preparo.`
      );
    } else {
      setLastOrderMsg(`✅ Pedido ${orderId} enviado com sucesso para o estabelecimento!`);
    }
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponFeedback("");
    setCashChangeFor("");
    setOrderNotes("");
    onClear();
    setSubmitting(false);
  }

  return (
    <>
      {totalItems > 0 && (
        <button
          onClick={() => {
            setLastOrderMsg("");
            setIsOpen(true);
          }}
          style={themeBgStyle}
          className={`fixed bottom-4 left-3 sm:bottom-6 sm:left-6 z-50 max-w-[calc(100vw-5.75rem)] sm:max-w-none ${themeBg} text-white px-4 py-3 sm:px-5 sm:py-3.5 rounded-full shadow-2xl flex items-center gap-2 sm:gap-3 font-bold text-xs sm:text-sm hover:scale-105 transition cursor-pointer`}
        >
          <ShoppingCart className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
          <span className="truncate">
            Ver Pedido ({totalItems})
            {totalValue > 0 ? ` • ${formatBRL(totalValue)}` : ""}
          </span>
        </button>
      )}

      {isOpen && (
        <div className="fixed inset-0 z-[60] flex justify-end bg-black/40 backdrop-blur-xs">
          <div className="w-full max-w-md bg-white h-full shadow-2xl flex flex-col justify-between">
            <div style={themeBgStyle} className={`${themeBg} text-white p-5 flex items-center justify-between`}>
              <div className="flex items-center gap-2 font-bold">
                <ShoppingCart className="w-5 h-5" />
                <span>Seu Pedido ({totalItems})</span>
              </div>
              <button onClick={() => setIsOpen(false)} className="text-white/80 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-6">
              {lastOrderMsg ? (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold text-center">
                    {lastOrderMsg}
                  </div>
                  {enforcePrepaidPix && pixKey && (
                    <div className="p-4 rounded-xl bg-purple-50 border border-purple-200 space-y-2">
                      <p className="text-xs font-extrabold uppercase text-purple-900">
                        Chave Pix da Loja ({lastOrderTotal})
                      </p>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 text-xs bg-white px-3 py-2 rounded-lg border border-purple-200 break-all font-bold text-slate-800">
                          {pixKey}
                        </code>
                        <button
                          type="button"
                          onClick={copyPixKey}
                          className="shrink-0 px-3 py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          {pixCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          {pixCopied ? "Copiado" : "Copiar"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : cart.length === 0 ? (
                <p className="text-center text-slate-400 text-sm py-10">Seu carrinho está vazio.</p>
              ) : (
                <>
                  <div className="space-y-3">
                    {cart.map((item) => (
                      <div key={item.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="font-bold text-sm text-slate-900 truncate">{item.title}</p>
                            <p className="text-xs text-slate-500">{formatDisplayPrice(item.price) || "Sob consulta"}</p>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item, item.qty - 1)}
                              className="w-7 h-7 rounded-lg bg-white border border-slate-300 flex items-center justify-center hover:bg-slate-100 cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-sm font-bold w-5 text-center">{item.qty}</span>
                            <button
                              type="button"
                              onClick={() => onUpdateQty(item, item.qty + 1)}
                              className="w-7 h-7 rounded-lg bg-white border border-slate-300 flex items-center justify-center hover:bg-slate-100 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        {onUpdateNote && (
                          <input
                            type="text"
                            maxLength={140}
                            placeholder="Obs do item (ex: bem passada, sem cebola, molho à parte...)"
                            value={item.note || ""}
                            onChange={(e) => onUpdateNote(item.id, e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs text-slate-700 placeholder:text-slate-400 outline-none focus:border-blue-400"
                          />
                        )}
                      </div>
                    ))}

                    <div className="pt-2 space-y-1">
                      <div className="flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedCoupon(null);
                            setCouponFeedback("");
                            onClear();
                          }}
                          className="text-xs text-rose-600 hover:underline flex items-center gap-1 font-semibold"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Limpar carrinho
                        </button>
                        {subtotalValue > 0 && (deliveryFeeValue > 0 || discountValue > 0) && (
                          <p className="text-xs text-slate-500 text-right">
                            Subtotal: {formatBRL(subtotalValue)}
                            {discountValue > 0 ? ` − Desc: ${formatBRL(discountValue)}` : ""}
                            {deliveryFeeValue > 0 ? ` + Entrega: ${formatBRL(deliveryFeeValue)}` : ""}
                          </p>
                        )}
                      </div>
                      {totalValue > 0 && (
                        <p className="text-base font-extrabold text-slate-900 text-right">
                          Total: {formatBRL(totalValue)}
                        </p>
                      )}
                    </div>

                    {hasActiveCoupons && (
                      <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200/80 space-y-2">
                        <label className="text-[11px] font-bold uppercase text-amber-900 flex items-center gap-1">
                          <Tag className="w-3.5 h-3.5" /> Cupom de Desconto
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            placeholder="Digite o código (ex: ZAP10)"
                            value={couponInput}
                            onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                            className="flex-1 px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-xs font-bold uppercase outline-none"
                          />
                          <button
                            type="button"
                            onClick={handleApplyCoupon}
                            disabled={checkingCoupon}
                            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {checkingCoupon ? "..." : "Aplicar"}
                          </button>
                        </div>
                        {couponFeedback && (
                          <div className="flex items-center justify-between gap-2">
                            <p
                              className={`text-xs font-semibold ${
                                appliedCoupon ? "text-emerald-700" : "text-rose-600"
                              }`}
                            >
                              {couponFeedback}
                            </p>
                            {appliedCoupon && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAppliedCoupon(null);
                                  setCouponFeedback("");
                                  setCouponInput("");
                                }}
                                className="text-[11px] text-slate-500 hover:text-rose-600 underline cursor-pointer"
                              >
                                Remover
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {errorMsg && (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                      {errorMsg}
                    </div>
                  )}

                  <form id="checkout-form" onSubmit={handleCheckout} className="space-y-3 pt-4 border-t border-slate-200">
                    <h4 className="text-xs font-bold uppercase text-slate-500">Dados para Finalizar</h4>

                    {isWhatsAppOnly && (
                      <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-medium">
                        📲 Ao finalizar, seu pedido será aberto pronto no <strong>WhatsApp da loja</strong> para confirmação com seu número.
                      </div>
                    )}

                    <input
                      type="text"
                      required
                      placeholder="Seu Nome"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                    />
                    <input
                      type="tel"
                      required
                      placeholder="Seu WhatsApp com DDD (ex: 65 99999-9999)"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={deliveryType}
                        onChange={(e) => setDeliveryType(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                      >
                        <option value="Entrega">Entrega (Delivery)</option>
                        <option value="Retirada">Retirar no Local (Grátis)</option>
                      </select>
                      {enforcePrepaidPix ? (
                        <div className="px-3 py-2 rounded-xl border border-purple-300 bg-purple-50 text-purple-900 text-xs font-extrabold flex items-center justify-center">
                          Pix (Antecipado)
                        </div>
                      ) : (
                        <select
                          value={payment}
                          onChange={(e) => setPayment(e.target.value)}
                          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                        >
                          <option value="Pix">Pix</option>
                          <option value="Cartão">Cartão</option>
                          <option value="Dinheiro">Dinheiro</option>
                        </select>
                      )}
                    </div>

                    {!enforcePrepaidPix && payment === "Dinheiro" && (
                      <input
                        type="text"
                        maxLength={40}
                        placeholder="💵 Precisa de troco para quanto? (ex: R$ 100 ou Sem troco)"
                        value={cashChangeFor}
                        onChange={(e) => setCashChangeFor(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50/40 text-sm outline-none"
                      />
                    )}

                    {pixKey && (enforcePrepaidPix || payment === "Pix") && (
                      <div className="p-3 rounded-xl bg-purple-50/80 border border-purple-200 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold uppercase text-purple-900 flex items-center gap-1">
                            <ShieldCheck className="w-3.5 h-3.5" /> Chave Pix da Loja
                          </span>
                          <button
                            type="button"
                            onClick={copyPixKey}
                            className="px-2.5 py-1 rounded-md bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                          >
                            {pixCopied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                            {pixCopied ? "Copiado!" : "Copiar Chave"}
                          </button>
                        </div>
                        <code className="block text-xs bg-white px-2.5 py-1.5 rounded-lg border border-purple-200 break-all font-bold text-slate-800">
                          {pixKey}
                        </code>
                        {enforcePrepaidPix && (
                          <p className="text-[11px] text-purple-900/90 leading-snug">
                            Pedidos pelo site são confirmados via Pix antecipado para agilizar seu preparo. Caso não fique satisfeito, fale com nossa gerência que resolvemos ou devolvemos seu valor.
                          </p>
                        )}
                      </div>
                    )}
                    {deliveryType === "Entrega" && deliveryFeeMode === "neighborhood" && validZones.length > 0 && (
                      <select
                        required
                        value={selectedZoneName}
                        onChange={(e) => setSelectedZoneName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                      >
                        <option value="">Selecione seu bairro...</option>
                        {validZones.map((z) => (
                          <option key={z.name} value={z.name}>
                            {z.name} — {z.fee ? formatDisplayPrice(z.fee) : "Grátis"}
                          </option>
                        ))}
                      </select>
                    )}
                    {deliveryType === "Entrega" && deliveryFeeMode === "fixed" && deliveryFeeLabel && (
                      <p className="text-xs text-slate-600 bg-slate-100 px-3 py-2 rounded-lg font-medium">
                        🚚 Taxa fixa de entrega: <strong>{deliveryFeeLabel}</strong>
                      </p>
                    )}
                    {deliveryType === "Entrega" && (
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={handleUseMyLocation}
                          disabled={locating}
                          className="w-full py-2 px-3 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-800 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                        >
                          <MapPin className="w-3.5 h-3.5" />
                          {locating ? "Buscando sua localização GPS..." : "Usar minha localização atual (GPS)"}
                        </button>
                        {geoHint && (
                          <p className="text-[11px] text-blue-700 font-medium leading-snug">{geoHint}</p>
                        )}
                        <input
                          type="text"
                          required
                          placeholder={
                            gpsLink
                              ? "Complete com número da casa, apto, hotel ou referência"
                              : deliveryFeeMode === "neighborhood" && validZones.length > 0
                              ? "Rua, número e ponto de referência"
                              : "Rua, número e bairro para entrega"
                          }
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                        />
                      </div>
                    )}
                    <textarea
                      rows={2}
                      maxLength={220}
                      placeholder="📝 Observações gerais do pedido (opcional — ex: portão azul, sem talher, mandar guardanapo...)"
                      value={orderNotes}
                      onChange={(e) => setOrderNotes(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm outline-none resize-none"
                    />
                  </form>
                </>
              )}
            </div>

            {cart.length > 0 && !lastOrderMsg && (
              <div className="p-5 border-t border-slate-200 bg-slate-50">
                <button
                  type="submit"
                  form="checkout-form"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm shadow-lg flex items-center justify-center gap-2 transition disabled:opacity-50"
                >
                  <MessageCircle className="w-5 h-5" />
                  {submitting
                    ? "Enviando..."
                    : isWhatsAppOnly
                    ? "Confirmar e Enviar pelo WhatsApp"
                    : enforcePrepaidPix
                    ? "Registrar Pedido (Pix Antecipado)"
                    : "Finalizar Pedido"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
