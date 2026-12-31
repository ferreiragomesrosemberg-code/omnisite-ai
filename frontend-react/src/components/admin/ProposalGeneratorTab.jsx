import { useState, useMemo } from "react";
import {
  FileText,
  Printer,
  Copy,
  Check,
  MessageCircle,
  Sparkles,
  Store,
  Stethoscope,
  Wrench,
  ShoppingBag,
  Gift,
  QrCode,
  ExternalLink,
} from "lucide-react";
import { useDialog } from "../ui/DialogProvider";

const SEGMENTS = {
  delivery: {
    id: "delivery",
    label: "Delivery, Bar & Restaurante",
    icon: Store,
    accent: "#059669",
    accentSoft: "#ecfdf5",
    badge: "Bares, Espetarias, Pizzarias & Delivery",
    headline: "Venda direto no WhatsApp e no Site Próprio — com 0% de comissão por pedido.",
    painPoint:
      "Enquanto aplicativos cobram de 12% a 27% de cada venda (R$ 1.800 a R$ 4.000/mês num movimento de R$ 15 mil), na CiberCosmos IA você paga um valor fixo único e fica com 100% do seu faturamento.",
    benefits: [
      {
        title: "Atendente IA no WhatsApp 24h (Texto + Áudio)",
        desc: "Entende pedidos por texto e ouve áudios dos clientes nativamente, tira dúvidas do cardápio, soma a taxa por bairro e fecha o pedido em segundos.",
      },
      {
        title: "Comanda Térmica + QR Code GPS pro Motoboy",
        desc: "Pedido confirmado imprime na hora no balcão/cozinha com letra grande e um QR Code de rota no Google Maps pro motoboy apenas apontar a câmera.",
      },
      {
        title: "Site Próprio com 4 Layouts + Vendedora Inteligente",
        desc: "Cardápio digital rápido, cupons de desconto, combos da semana e sugestão educada de bebidas/acompanhamentos para aumentar o ticket médio.",
      },
      {
        title: "Controle Total e Privacidade do Caixa",
        desc: "Continue usando seu WhatsApp normalmente no celular (se você responder, a IA pausa sozinha) e tenha relatórios financeiros 100% privados.",
      },
    ],
    demoLabel: "Delivery Modelo ao Vivo",
    whatsappHook:
      "montei uma apresentação rápida de como vocês podem receber pedidos no WhatsApp 24h (inclusive por áudio) com site próprio e 0% de comissão",
  },
  clinic: {
    id: "clinic",
    label: "Clínica, Consultório & Laboratório",
    icon: Stethoscope,
    accent: "#0284c7",
    accentSoft: "#f0f9ff",
    badge: "Clínicas, Consultórios, Estética & Exames",
    headline: "Agenda organizada 24h no WhatsApp, leitura de guias por foto e Modo TV na recepção.",
    painPoint:
      "Recepção sobrecarregada perde pacientes que chamam fora do horário ou desistem de esperar resposta. Nossa IA atende na hora, evita duplo agendamento e eleva o padrão visual da clínica.",
    benefits: [
      {
        title: "Agendamento Inteligente 24h (Sem Horário Duplo)",
        desc: "A IA informa convênios, valores, horários livres por especialista e confirma o agendamento direto na sua agenda do painel.",
      },
      {
        title: "IA que Enxerga Foto de Guia Médica / Pedido de Exame",
        desc: "O paciente envia a foto da guia do SUS ou do pedido médico no WhatsApp e a IA lê o exame automaticamente para agilizar o atendimento.",
      },
      {
        title: "Modo TV Sala de Espera em Nuvem (Sem Pen-Drive!)",
        desc: "Transforme a TV da recepção num painel digital moderno com equipe médica, especialidades, vídeo institucional, relógio e QR Code.",
      },
      {
        title: "Avisos Automáticos no WhatsApp + Relatórios Privados",
        desc: "Ao confirmar ou concluir o atendimento no painel, o paciente recebe o aviso automático no WhatsApp — com privacidade total dos seus dados.",
      },
    ],
    demoLabel: "Clínica Modelo + Modo TV ao Vivo",
    whatsappHook:
      "preparei uma apresentação rápida de como automatizar agendamentos no WhatsApp 24h (inclusive lendo foto de guia médica) e ainda modernizar a TV da recepção",
  },
  workshop: {
    id: "workshop",
    label: "Oficina Mecânica & Auto Center",
    icon: Wrench,
    accent: "#d97706",
    accentSoft: "#fffbeb",
    badge: "Oficinas Mecânicas, Alinhamento & Auto Centers",
    headline: "Atendimento mãos livres no pátio: agenda de serviços, diagnóstico visual e aviso de carro pronto.",
    painPoint:
      "Com a mão suja de graxa e o pátio cheio, parar toda hora pra responder preço e horário no WhatsApp atrasa o serviço. A IA organiza a fila enquanto sua equipe foca nos carros.",
    benefits: [
      {
        title: "Agenda de Revisões, Troca de Óleo e Alinhamento",
        desc: "O cliente escolhe o serviço, informa modelo/placa do veículo e agenda o horário livre sem congestionar o telefone da oficina.",
      },
      {
        title: "IA que Analisa Foto da Luz do Painel ou Peça",
        desc: "O cliente manda foto da luz acesa no painel ou do vazamento no WhatsApp e a IA orienta e já encaminha o agendamento da avaliação.",
      },
      {
        title: "Aviso Automático 'Carro Pronto para Retirada'",
        desc: "Terminou o serviço? Em 1 clique no painel, o sistema avisa automaticamente o cliente no WhatsApp que o veículo já pode ser retirado.",
      },
      {
        title: "Site Rápido + Placa QR Code de Balcão + Modo TV",
        desc: "Vitrine limpa e profissional (com ou sem fotos) + Placa QR Code pronta para imprimir na recepção e painel digital pra sala de espera.",
      },
    ],
    demoLabel: "Mecânica Modelo ao Vivo",
    whatsappHook:
      "montei uma apresentação rápida de como organizar agendamentos de revisão/serviços no WhatsApp 24h e avisar o cliente em 1 clique quando o carro ficar pronto",
  },
  retail: {
    id: "retail",
    label: "Salão, Barbearia & Comércio Local",
    icon: ShoppingBag,
    accent: "#7c3aed",
    accentSoft: "#f5f3ff",
    badge: "Salões, Barbearias, Pet Shops & Lojas",
    headline: "Sua vitrine profissional na internet + atendente IA 24h no WhatsApp por valor fixo.",
    painPoint:
      "Clientes pesquisam preços e horários à noite e nos fins de semana. Quem responde na hora com uma vitrine profissional fecha a venda antes da concorrência.",
    benefits: [
      {
        title: "Vitrine Digital Profissional com 4 Modelos de Layout",
        desc: "Catálogo completo com fotos, variações, preços e visual trocável em 1 clique — pronto pra colocar na bio do Instagram.",
      },
      {
        title: "Atendente IA no WhatsApp 24h (Texto e Áudio)",
        desc: "Responde preços, endereço, horários e tira dúvidas dos clientes instantaneamente, sem você perder o WhatsApp do seu celular.",
      },
      {
        title: "Placa QR Code Pronta para Imprimir no Balcão",
        desc: "Gere em 1 clique a placa de mesa/balcão com sua logo para o cliente acessar seu catálogo e novidades direto pelo celular.",
      },
      {
        title: "Entrega Chave na Mão + 15 Dias Grátis",
        desc: "Você não perde tempo configurando tudo sozinho: envia seus serviços/produtos e entregamos sua página pronta para rodar.",
      },
    ],
    demoLabel: "Modelos ao Vivo no Site",
    whatsappHook:
      "montei uma apresentação rápida de como colocar sua vitrine online com atendimento automático por IA no WhatsApp 24h",
  },
};

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function cleanPhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.startsWith("55") ? digits : `55${digits}`;
}

export default function ProposalGeneratorTab({ companies = [] }) {
  const dialog = useDialog();
  const [clientName, setClientName] = useState("");
  const [contactName, setContactName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [segment, setSegment] = useState("delivery");
  const [monthlyPrice, setMonthlyPrice] = useState("R$ 100,00");
  const [trialLabel, setTrialLabel] = useState("15 dias grátis (sem cartão e sem fidelidade)");
  const [includeVipBonus, setIncludeVipBonus] = useState(true);
  const [customNote, setCustomNote] = useState("");
  const [customDemoSlug, setCustomDemoSlug] = useState("");

  const [sellerName, setSellerName] = useState(
    () => localStorage.getItem("cibercosmos_seller_name") || "Rosemberg Gomes"
  );
  const [sellerPhone, setSellerPhone] = useState(
    () => localStorage.getItem("cibercosmos_seller_phone") || ""
  );
  const [copiedMsg, setCopiedMsg] = useState(false);

  const seg = SEGMENTS[segment] || SEGMENTS.delivery;
  const origin = typeof window !== "undefined" ? window.location.origin : "https://omnisite-ai.onrender.com";

  // Escolhe automaticamente o link do modelo ao vivo correspondente ao segmento
  const demoUrl = useMemo(() => {
    if (customDemoSlug) {
      return `${origin}/loja/${encodeURIComponent(customDemoSlug)}`;
    }
    const match = companies.find((c) => {
      if (segment === "clinic") return c.business_type === "clinic";
      if (segment === "workshop") return c.business_type === "workshop";
      if (segment === "delivery") return c.business_type === "delivery";
      return false;
    });
    if (match?.slug) {
      return `${origin}/loja/${encodeURIComponent(match.slug)}`;
    }
    return origin;
  }, [companies, segment, customDemoSlug, origin]);

  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=280x280&margin=8&data=${encodeURIComponent(
    demoUrl
  )}`;

  const displayClient = clientName.trim() || "Sua Empresa";
  const todayStr = new Date().toLocaleDateString("pt-BR");

  function saveSellerInfo(nameVal, phoneVal) {
    setSellerName(nameVal);
    setSellerPhone(phoneVal);
    try {
      localStorage.setItem("cibercosmos_seller_name", nameVal);
      localStorage.setItem("cibercosmos_seller_phone", phoneVal);
    } catch {
      // ignore storage errors
    }
  }

  function fillFromCompany(slug) {
    setCustomDemoSlug(slug);
    const found = companies.find((c) => c.slug === slug);
    if (!found) return;
    setClientName(found.name || "");
    if (found.phone) setClientPhone(found.phone);
    if (found.business_type === "clinic") setSegment("clinic");
    else if (found.business_type === "workshop") setSegment("workshop");
    else if (found.business_type === "delivery") setSegment("delivery");
    else setSegment("retail");
  }

  function buildWhatsAppMessage() {
    const greeting = contactName.trim()
      ? `Olá, ${contactName.trim()}! Tudo bem?`
      : `Olá! Tudo bem?`;
    const intro = `Aqui é o *${sellerName.trim() || "Rosemberg"}*, da *CiberCosmos IA*.`;
    const target = clientName.trim()
      ? `Pensando na *${clientName.trim()}*, ${seg.whatsappHook}.`
      : `Passando rapidinho pra compartilhar uma apresentação de como funciona a *CiberCosmos IA* — ${seg.whatsappHook}.`;
    const bonusLine = includeVipBonus
      ? `\n🎁 *Condição especial de lançamento:* entregamos tudo pronto (chave na mão) + *${trialLabel}* para testar na prática!`
      : `\n✅ *Teste sem compromisso:* ${trialLabel} — e depois apenas *${monthlyPrice}/mês fixos* (0% de comissão).`;
    const noteLine = customNote.trim() ? `\n\n📌 ${customNote.trim()}` : "";
    return `${greeting}\n\n${intro}\n${target}${bonusLine}${noteLine}\n\n👀 *Veja funcionando ao vivo agora:*\n${demoUrl}\n\n🌐 *Conheça a plataforma completa (e converse com nossa IA Ayla):*\n${origin}\n\nSe quiser dar uma olhada sem compromisso, me chama aqui que eu ativo o teste pra você! 😊`;
  }

  function handleCopyWhatsApp() {
    navigator.clipboard?.writeText(buildWhatsAppMessage());
    setCopiedMsg(true);
    setTimeout(() => setCopiedMsg(false), 2500);
  }

  function handleOpenWhatsApp() {
    const msg = encodeURIComponent(buildWhatsAppMessage());
    const phone = cleanPhone(clientPhone);
    const url = phone
      ? `https://wa.me/${phone}?text=${msg}`
      : `https://wa.me/?text=${msg}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function handlePrintPDF() {
    const win = window.open("", "_blank", "width=900,height=1150");
    if (!win) {
      dialog.toast({
        title: "Pop-up bloqueado",
        message: "Permita pop-ups no navegador para abrir a proposta em PDF/Impressão.",
        tone: "warning",
      });
      return;
    }

    const benefitsHtml = seg.benefits
      .map(
        (b) => `
      <div class="benefit">
        <div class="b-dot" style="background:${seg.accent};"></div>
        <div>
          <div class="b-title">${escapeHtml(b.title)}</div>
          <div class="b-desc">${escapeHtml(b.desc)}</div>
        </div>
      </div>`
      )
      .join("");

    const bonusHtml = includeVipBonus
      ? `<div class="bonus-box">
          <strong>🎁 Bônus de Lançamento Incluído:</strong> Entrega Chave na Mão (nossa equipe cadastra seu catálogo/serviços e configura sua IA) + Placa QR Code pronta para imprimir no balcão!
        </div>`
      : "";

    const noteHtml = customNote.trim()
      ? `<div class="note-box"><strong>Observação exclusiva:</strong> ${escapeHtml(customNote.trim())}</div>`
      : "";

    const greetingLine = contactName.trim()
      ? `Preparada especialmente para <strong>${escapeHtml(contactName.trim())}</strong> • `
      : "";

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Proposta Comercial — ${escapeHtml(displayClient)} | CiberCosmos IA</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Segoe UI', Arial, sans-serif; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    @page { size: A4; margin: 0; }
    body { background: #e2e8f0; display: flex; justify-content: center; padding: 16px; }
    .page {
      width: 210mm;
      min-height: 297mm;
      background: #ffffff;
      color: #0f172a;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      overflow: hidden;
      box-shadow: 0 20px 50px rgba(15, 23, 42, 0.18);
    }
    .hero {
      background: linear-gradient(135deg, #020617 0%, #0f172a 65%, #064e3b 100%);
      color: #ffffff;
      padding: 26px 32px 24px;
      position: relative;
    }
    .top-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand-icon {
      width: 38px; height: 38px; border-radius: 10px;
      background: linear-gradient(135deg, #34d399, #06b6d4);
      display: flex; align-items: center; justify-content: center;
      color: #020617; font-weight: 900; font-size: 18px;
    }
    .brand-name { font-size: 19px; font-weight: 900; letter-spacing: -0.3px; }
    .brand-sub { font-size: 10px; text-transform: uppercase; letter-spacing: 1.5px; color: #34d399; font-weight: 700; }
    .meta { text-align: right; font-size: 11px; color: #cbd5e1; }
    .meta strong { color: #ffffff; display: block; font-size: 12px; }
    .pill {
      display: inline-block;
      background: rgba(16, 185, 129, 0.16);
      border: 1px solid rgba(52, 211, 153, 0.45);
      color: #6ee7b7;
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 1px;
      padding: 4px 12px;
      border-radius: 999px;
      margin-bottom: 8px;
    }
    .client-title { font-size: 27px; font-weight: 900; line-height: 1.15; margin-bottom: 6px; }
    .client-sub { font-size: 13px; color: #cbd5e1; line-height: 1.45; max-width: 92%; }
    .content { padding: 22px 32px; flex: 1; display: flex; flex-direction: column; gap: 16px; }
    .pain-box {
      background: ${seg.accentSoft};
      border-left: 4px solid ${seg.accent};
      padding: 12px 16px;
      border-radius: 0 12px 12px 0;
      font-size: 12.5px;
      line-height: 1.5;
      color: #1e293b;
    }
    .section-label {
      font-size: 11px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 1.2px;
      color: #64748b;
      margin-bottom: 10px;
    }
    .benefits-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
    .benefit {
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 12px 14px;
      display: flex;
      gap: 10px;
      align-items: flex-start;
      background: #f8fafc;
    }
    .b-dot { width: 10px; height: 10px; border-radius: 999px; margin-top: 4px; flex-shrink: 0; }
    .b-title { font-size: 12.5px; font-weight: 800; color: #0f172a; margin-bottom: 3px; }
    .b-desc { font-size: 11.2px; color: #475569; line-height: 1.4; }
    .pricing-row {
      display: grid;
      grid-template-columns: 1.45fr 1fr;
      gap: 14px;
      align-items: stretch;
    }
    .price-card {
      background: #0f172a;
      color: #ffffff;
      border-radius: 16px;
      padding: 18px 20px;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
    }
    .price-tag { font-size: 10px; text-transform: uppercase; letter-spacing: 1px; color: #34d399; font-weight: 800; }
    .price-val { font-size: 32px; font-weight: 900; color: #ffffff; margin: 4px 0; }
    .price-val span { font-size: 13px; font-weight: 600; color: #94a3b8; }
    .price-list { list-style: none; margin-top: 8px; font-size: 11.5px; color: #e2e8f0; display: flex; flex-direction: column; gap: 5px; }
    .qr-card {
      border: 2px dashed ${seg.accent};
      border-radius: 16px;
      padding: 14px;
      text-align: center;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      background: #ffffff;
    }
    .qr-card img { width: 112px; height: 112px; display: block; margin-bottom: 6px; }
    .qr-title { font-size: 11.5px; font-weight: 900; color: #0f172a; }
    .qr-url { font-size: 9.5px; color: #475569; word-break: break-all; margin-top: 3px; }
    .bonus-box {
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #065f46;
      border-radius: 12px;
      padding: 10px 14px;
      font-size: 11.8px;
      line-height: 1.45;
    }
    .note-box {
      background: #fefce8;
      border: 1px solid #fde68a;
      color: #854d0e;
      border-radius: 12px;
      padding: 10px 14px;
      font-size: 11.8px;
      line-height: 1.45;
    }
    .footer {
      background: #f8fafc;
      border-top: 1px solid #e2e8f0;
      padding: 14px 32px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 11.5px;
      color: #334155;
    }
    .footer strong { color: #0f172a; }
    .no-print {
      position: fixed; top: 14px; right: 14px; display: flex; gap: 8px; z-index: 99;
    }
    .no-print button {
      background: #059669; color: #fff; border: none; padding: 10px 18px;
      border-radius: 10px; font-weight: 800; font-size: 13px; cursor: pointer;
      box-shadow: 0 6px 18px rgba(5,150,105,0.35);
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .page { box-shadow: none; width: 210mm; min-height: 297mm; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <button onclick="window.print()">🖨️ Salvar em PDF / Imprimir</button>
  </div>
  <div class="page">
    <div class="hero">
      <div class="top-row">
        <div class="brand">
          <div class="brand-icon">IA</div>
          <div>
            <div class="brand-name">CiberCosmos IA</div>
            <div class="brand-sub">Site Próprio + Atendimento IA 24h</div>
          </div>
        </div>
        <div class="meta">
          <strong>PROPOSTA COMERCIAL</strong>
          Emitida em ${escapeHtml(todayStr)} • Válida por 15 dias
        </div>
      </div>
      <div class="pill">${escapeHtml(seg.badge)}</div>
      <div class="client-title">Proposta Exclusiva para ${escapeHtml(displayClient)}</div>
      <div class="client-sub">${greetingLine}${escapeHtml(seg.headline)}</div>
    </div>

    <div class="content">
      <div class="pain-box">
        <strong>Por que adotar agora?</strong> ${escapeHtml(seg.painPoint)}
      </div>

      <div>
        <div class="section-label">O que a ${escapeHtml(displayClient)} recebe na plataforma completa</div>
        <div class="benefits-grid">${benefitsHtml}</div>
      </div>

      ${bonusHtml}
      ${noteHtml}

      <div class="pricing-row">
        <div class="price-card">
          <div>
            <div class="price-tag">Plano Completo • Sem Surpresas</div>
            <div class="price-val">${escapeHtml(monthlyPrice)} <span>/ mês fixos</span></div>
            <ul class="price-list">
              <li>✅ <strong>0% de comissão</strong> sobre vendas ou agendamentos</li>
              <li>✅ <strong>${escapeHtml(trialLabel)}</strong></li>
              <li>✅ <strong>Sem contrato de fidelidade</strong> ou multa de cancelamento</li>
              <li>✅ <strong>Privacidade total:</strong> faturamento e relatórios 100% exclusivos</li>
            </ul>
          </div>
        </div>

        <div class="qr-card">
          <img src="${qrSrc}" alt="QR Code Modelo ao Vivo" />
          <div class="qr-title">📱 ${escapeHtml(seg.demoLabel)}</div>
          <div class="qr-url">Aponte a câmera e teste funcionando agora:<br/>${escapeHtml(demoUrl)}</div>
        </div>
      </div>
    </div>

    <div class="footer">
      <div>
        <strong>${escapeHtml(sellerName.trim() || "CiberCosmos IA")}</strong> • Consultor CiberCosmos IA
        ${sellerPhone.trim() ? `• WhatsApp: <strong>${escapeHtml(sellerPhone.trim())}</strong>` : ""}
      </div>
      <div>🌐 ${escapeHtml(origin)}</div>
    </div>
  </div>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-extrabold uppercase tracking-wider mb-1.5">
              <Sparkles className="w-3 h-3" /> Exclusivo Super Admin • Kit Vendedor
            </span>
            <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-2">
              <FileText className="w-6 h-6 text-emerald-600" /> Gerador de Proposta Comercial em PDF
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 mt-1">
              Digite o nome do comércio, escolha o segmento e gere em 1 clique uma proposta executiva de 1 página (A4) + texto pronto para enviar no WhatsApp!
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Coluna Esquerda: Formulário Rápido */}
        <div className="lg:col-span-5 bg-white rounded-2xl shadow-sm border border-slate-200 p-5 sm:p-6 space-y-5">
          {/* Atalho: preencher de uma empresa já cadastrada */}
          {companies.length > 0 && (
            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                ⚡ Atalho: puxar de uma empresa já cadastrada (opcional)
              </label>
              <select
                value={customDemoSlug}
                onChange={(e) => fillFromCompany(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-slate-50 focus:border-emerald-500 outline-none"
              >
                <option value="">— Preencher manualmente (novo prospecto) —</option>
                {companies.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name} ({c.business_type})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Segmento */}
          <div>
            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
              1. Segmento do Cliente
            </label>
            <div className="grid grid-cols-2 gap-2">
              {Object.values(SEGMENTS).map((s) => {
                const Icon = s.icon;
                const active = segment === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setSegment(s.id);
                      setCustomDemoSlug("");
                    }}
                    className={`p-2.5 rounded-xl border text-left transition flex items-center gap-2 cursor-pointer ${
                      active
                        ? "bg-slate-900 text-white border-slate-900 shadow"
                        : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? "text-emerald-400" : "text-slate-500"}`} />
                    <span className="text-xs font-bold leading-tight">{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dados do Cliente */}
          <div className="space-y-3">
            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">
              2. Dados do Comércio / Prospecto
            </label>
            <input
              type="text"
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Nome da empresa (ex: Espetos & Cia, Clínica Saúde...)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-emerald-500 outline-none"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={contactName}
                onChange={(e) => setContactName(e.target.value)}
                placeholder="Nome do dono (opcional)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-emerald-500 outline-none"
              />
              <input
                type="text"
                value={clientPhone}
                onChange={(e) => setClientPhone(e.target.value)}
                placeholder="WhatsApp (ex: 65 99999-9999)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-emerald-500 outline-none"
              />
            </div>
          </div>

          {/* Condição Comercial */}
          <div className="space-y-3 pt-2 border-t border-slate-100">
            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">
              3. Condição & Bônus
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block mb-1">Valor mensal</span>
                <input
                  type="text"
                  value={monthlyPrice}
                  onChange={(e) => setMonthlyPrice(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-bold"
                />
              </div>
              <div>
                <span className="text-[11px] font-semibold text-slate-500 block mb-1">Período grátis</span>
                <input
                  type="text"
                  value={trialLabel}
                  onChange={(e) => setTrialLabel(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50 border border-emerald-200 cursor-pointer">
              <input
                type="checkbox"
                checked={includeVipBonus}
                onChange={(e) => setIncludeVipBonus(e.target.checked)}
                className="mt-0.5 accent-emerald-600 w-4 h-4"
              />
              <span className="text-xs text-emerald-900 font-semibold leading-snug">
                <Gift className="w-3.5 h-3.5 inline mr-1 text-emerald-600" />
                Incluir Bônus de Lançamento (Entrega Chave na Mão + Placa QR Code de balcão)
              </span>
            </label>

            <textarea
              rows={2}
              value={customNote}
              onChange={(e) => setCustomNote(e.target.value)}
              placeholder="Observação personalizada opcional (ex: Já montei uma prévia personalizada pra você conferir sem compromisso!)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:border-emerald-500 outline-none"
            />
          </div>

          {/* Assinatura do Consultor */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">
              4. Sua Assinatura no Rodapé (salva automático)
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <input
                type="text"
                value={sellerName}
                onChange={(e) => saveSellerInfo(e.target.value, sellerPhone)}
                placeholder="Seu nome"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
              <input
                type="text"
                value={sellerPhone}
                onChange={(e) => saveSellerInfo(sellerName, e.target.value)}
                placeholder="Seu WhatsApp de contato"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>

          {/* Botões de Ação */}
          <div className="pt-2 space-y-2.5">
            <button
              type="button"
              onClick={handlePrintPDF}
              className="w-full py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Printer className="w-4 h-4" /> Gerar PDF / Imprimir Proposta (A4)
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleCopyWhatsApp}
                className="py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                {copiedMsg ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" /> Copiado!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copiar Texto Zap
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleOpenWhatsApp}
                className="py-2.5 px-3 rounded-xl bg-green-600 hover:bg-green-700 text-white font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <MessageCircle className="w-3.5 h-3.5" /> Abrir no WhatsApp
              </button>
            </div>
          </div>
        </div>

        {/* Coluna Direita: Prévia Ao Vivo da Folha A4 */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
              👀 Prévia ao Vivo da Proposta (1 Página A4)
            </span>
            <a
              href={demoUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-bold text-emerald-600 hover:underline flex items-center gap-1"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Testar link do QR Code
            </a>
          </div>

          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
            {/* Topo escuro da Proposta */}
            <div className="bg-gradient-to-br from-slate-950 via-slate-900 to-emerald-950 text-white p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 font-black flex items-center justify-center text-sm shadow">
                    IA
                  </div>
                  <div>
                    <p className="font-black text-base leading-none">CiberCosmos IA</p>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-400 mt-0.5">
                      Site Próprio + Atendimento IA 24h
                    </p>
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-300">
                  <strong className="text-white block">PROPOSTA COMERCIAL</strong>
                  {todayStr}
                </div>
              </div>

              <span className="inline-block px-3 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-extrabold uppercase tracking-wider">
                {seg.badge}
              </span>

              <h3 className="text-2xl font-black leading-tight">
                Proposta Exclusiva para {displayClient}
              </h3>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {contactName.trim() && (
                  <>
                    Preparada para <strong className="text-white">{contactName.trim()}</strong> •{" "}
                  </>
                )}
                {seg.headline}
              </p>
            </div>

            {/* Corpo da Proposta */}
            <div className="p-6 space-y-4">
              <div
                className="p-3.5 rounded-r-xl text-xs sm:text-[13px] text-slate-800 leading-relaxed"
                style={{
                  backgroundColor: seg.accentSoft,
                  borderLeft: `4px solid ${seg.accent}`,
                }}
              >
                <strong>Por que adotar agora?</strong> {seg.painPoint}
              </div>

              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2.5">
                  O que a {displayClient} recebe na plataforma completa
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {seg.benefits.map((b) => (
                    <div
                      key={b.title}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-start gap-2.5"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full mt-1 shrink-0"
                        style={{ backgroundColor: seg.accent }}
                      />
                      <div>
                        <p className="text-xs font-extrabold text-slate-900">{b.title}</p>
                        <p className="text-[11px] text-slate-600 leading-snug mt-0.5">{b.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {includeVipBonus && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs">
                  <strong>🎁 Bônus de Lançamento Incluído:</strong> Entrega Chave na Mão (nossa equipe cadastra seu catálogo/serviços e configura sua IA) + Placa QR Code pronta para imprimir no balcão!
                </div>
              )}

              {customNote.trim() && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                  <strong>Observação exclusiva:</strong> {customNote.trim()}
                </div>
              )}

              {/* Bloco Preço + QR Code */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 items-stretch">
                <div className="sm:col-span-7 bg-slate-900 text-white rounded-2xl p-4 flex flex-col justify-between">
                  <div>
                    <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-400">
                      Plano Completo • Sem Surpresas
                    </p>
                    <p className="text-3xl font-black mt-1">
                      {monthlyPrice}{" "}
                      <span className="text-xs font-semibold text-slate-400">/ mês fixos</span>
                    </p>
                  </div>
                  <ul className="mt-3 space-y-1 text-xs text-slate-200">
                    <li>✅ <strong>0% de comissão</strong> sobre vendas ou agendamentos</li>
                    <li>✅ <strong>{trialLabel}</strong></li>
                    <li>✅ <strong>Sem fidelidade</strong> ou multa de cancelamento</li>
                    <li>✅ <strong>Relatórios 100% privados</strong> do seu caixa</li>
                  </ul>
                </div>

                <div
                  className="sm:col-span-5 rounded-2xl p-3.5 bg-white text-center flex flex-col items-center justify-center border-2 border-dashed"
                  style={{ borderColor: seg.accent }}
                >
                  <img src={qrSrc} alt="QR Code Demo" className="w-24 h-24 rounded-lg mb-1.5" />
                  <p className="text-xs font-black text-slate-900 flex items-center gap-1">
                    <QrCode className="w-3.5 h-3.5" /> {seg.demoLabel}
                  </p>
                  <p className="text-[10px] text-slate-500 break-all mt-0.5">{demoUrl}</p>
                </div>
              </div>
            </div>

            {/* Rodapé da Proposta */}
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
              <span>
                <strong className="text-slate-900">{sellerName.trim() || "CiberCosmos IA"}</strong> • Consultor CiberCosmos IA
                {sellerPhone.trim() ? ` • Zap: ${sellerPhone.trim()}` : ""}
              </span>
              <span className="font-semibold text-slate-500">{origin}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
