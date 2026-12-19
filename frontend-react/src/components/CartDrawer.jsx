import { useState } from "react";
import { ShoppingCart, X, Plus, Minus, Trash2, MessageCircle } from "lucide-react";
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

export default function CartDrawer({ cart, onUpdateQty, onClear, slug, companyName, phone, orderChannel = "both", themeBg, themeBgStyle = {} }) {
  const [isOpen, setIsOpen] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [deliveryType, setDeliveryType] = useState("Entrega");
  const [address, setAddress] = useState("");
  const [payment, setPayment] = useState("Pix");
  const [submitting, setSubmitting] = useState(false);
  const [lastOrderMsg, setLastOrderMsg] = useState("");

  const totalItems = cart.reduce((acc, item) => acc + item.qty, 0);
  const totalValue = cart.reduce((acc, item) => acc + parsePrice(item.price) * item.qty, 0);

  if (totalItems === 0 && !isOpen) return null;

  async function handleCheckout(e) {
    e.preventDefault();
    setSubmitting(true);
    setLastOrderMsg("");

    const itemsLines = cart
      .map((i) => `• ${i.qty}x ${i.title}${i.price ? ` (${formatDisplayPrice(i.price)})` : ""}`)
      .join("\n");
    const totalFormatted = totalValue > 0 ? formatBRL(totalValue) : "A combinar";

    // 1. Salva no banco / Painel ao Vivo se o canal for 'live' ou 'both'
    let orderId = "";
    if (orderChannel === "live" || orderChannel === "both") {
      try {
        const res = await fetch(`${API_BASE_URL}/companies/${slug}/orders`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            customer_name: customerName.trim(),
            delivery_type: deliveryType,
            address: deliveryType === "Entrega" ? address.trim() : "",
            payment_method: payment,
            items_text: itemsLines,
            total_display: totalFormatted,
          }),
        });
        if (res.ok) {
          const saved = await res.json();
          orderId = `#${saved.id}`;
        }
      } catch (err) {
        console.error("Erro ao registrar pedido no painel:", err);
      }
    }

    // 2. Abre o WhatsApp se o canal for 'whatsapp' ou 'both' e houver telefone
    const cleanPhone = (phone || "").replace(/\D/g, "");
    if ((orderChannel === "whatsapp" || orderChannel === "both") && cleanPhone) {
      const msg = [
        `🛒 *Novo Pedido ${orderId} - ${companyName}*`,
        `👤 *Cliente:* ${customerName}`,
        ``,
        `*Itens:*`,
        itemsLines,
        ``,
        totalValue > 0 ? `💰 *Total estimado:* ${totalFormatted}` : "",
        `🚚 *Tipo:* ${deliveryType}`,
        deliveryType === "Entrega" && address ? `📍 *Endereço:* ${address}` : "",
        `💳 *Pagamento:* ${payment}`,
      ]
        .filter(Boolean)
        .join("\n");

      window.open(`https://wa.me/55${cleanPhone}?text=${encodeURIComponent(msg)}`, "_blank");
    }

    setLastOrderMsg(`✅ Pedido ${orderId} enviado com sucesso para o estabelecimento!`);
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
          className={`fixed bottom-6 left-6 z-50 ${themeBg} text-white px-5 py-3.5 rounded-full shadow-2xl flex items-center gap-3 font-bold text-sm hover:scale-105 transition cursor-pointer`}
        >
          <ShoppingCart className="w-5 h-5" />
          <span>
            Ver Pedido ({totalItems} {totalItems === 1 ? "item" : "itens"})
            {totalValue > 0 ? ` • ${formatBRL(totalValue)}` : ""}
          </span>
        </button>
      )}

      {isOpen && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs">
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
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold text-center">
                  {lastOrderMsg}
                </div>
              ) : cart.length === 0 ? (
                <p className="text-center text-slate-400 text-sm py-10">Seu carrinho está vazio.</p>
              ) : (
                <>
                  <div className="space-y-3">
                    {cart.map((item) => (
                      <div key={item.id} className="flex items-center justify-between gap-3 p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-slate-900 truncate">{item.title}</p>
                          <p className="text-xs text-slate-500">{formatDisplayPrice(item.price) || "Sob consulta"}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            onClick={() => onUpdateQty(item, item.qty - 1)}
                            className="w-7 h-7 rounded-lg bg-white border border-slate-300 flex items-center justify-center hover:bg-slate-100"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-sm font-bold w-5 text-center">{item.qty}</span>
                          <button
                            onClick={() => onUpdateQty(item, item.qty + 1)}
                            className="w-7 h-7 rounded-lg bg-white border border-slate-300 flex items-center justify-center hover:bg-slate-100"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}

                    <div className="flex items-center justify-between pt-2">
                      <button
                        type="button"
                        onClick={onClear}
                        className="text-xs text-rose-600 hover:underline flex items-center gap-1 font-semibold"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Limpar carrinho
                      </button>
                      {totalValue > 0 && (
                        <p className="text-base font-extrabold text-slate-900">
                          Total: {formatBRL(totalValue)}
                        </p>
                      )}
                    </div>
                  </div>

                  <form id="checkout-form" onSubmit={handleCheckout} className="space-y-3 pt-4 border-t border-slate-200">
                    <h4 className="text-xs font-bold uppercase text-slate-500">Dados para Finalizar</h4>
                    <input
                      type="text"
                      required
                      placeholder="Seu Nome"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={deliveryType}
                        onChange={(e) => setDeliveryType(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                      >
                        <option value="Entrega">Entrega (Delivery)</option>
                        <option value="Retirada">Retirar no Local</option>
                      </select>
                      <select
                        value={payment}
                        onChange={(e) => setPayment(e.target.value)}
                        className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white outline-none"
                      >
                        <option value="Pix">Pix</option>
                        <option value="Cartão">Cartão</option>
                        <option value="Dinheiro">Dinheiro</option>
                      </select>
                    </div>
                    {deliveryType === "Entrega" && (
                      <input
                        type="text"
                        required
                        placeholder="Rua, número e bairro para entrega"
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm outline-none"
                      />
                    )}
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
                  {submitting ? "Enviando..." : "Finalizar Pedido"}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
