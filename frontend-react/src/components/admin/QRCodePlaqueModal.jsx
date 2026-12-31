import { useState, useEffect } from "react";
import { X, Printer, QrCode, ExternalLink, Copy, Check } from "lucide-react";
import { useDialog } from "../ui/DialogProvider";

const COLOR_HEX = {
  blue: "#2563eb",
  emerald: "#059669",
  amber: "#d97706",
  rose: "#e11d48",
  purple: "#9333ea",
  slate: "#0f172a",
};

function resolveAccentColor(primaryColor) {
  if (primaryColor && primaryColor.startsWith("#")) return primaryColor;
  return COLOR_HEX[primaryColor] || COLOR_HEX.blue;
}

function defaultHeadlineFor(businessType) {
  if (businessType === "clinic") return "AGENDE SUA CONSULTA OU EXAME";
  if (businessType === "workshop") return "AGENDE SUA REVISÃO OU SERVIÇO";
  if (businessType === "retail") return "CONFIRA NOSSO CATÁLOGO ONLINE";
  return "PEÇA PELO NOSSO CARDÁPIO DIGITAL";
}

function defaultSublineFor(businessType) {
  if (businessType === "clinic")
    return "Veja especialidades, equipe, valores e agende seu horário direto pelo celular ou WhatsApp!";
  if (businessType === "workshop")
    return "Consulte serviços, combos de revisão e agende a entrada do seu veículo sem fila!";
  if (businessType === "retail")
    return "Veja todos os produtos, variações e tire dúvidas com nossa IA 24h!";
  return "Aponte a câmera do celular para ver o cardápio completo, promoções e pedir sem esperar!";
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export default function QRCodePlaqueModal({ isOpen, onClose, company }) {
  const dialog = useDialog();
  const btype = company?.business_type || "delivery";
  const [headline, setHeadline] = useState(defaultHeadlineFor(btype));
  const [subline, setSubline] = useState(defaultSublineFor(btype));
  const [sizeMode, setSizeMode] = useState("a4"); // a4 | compact
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (isOpen && company) {
      setHeadline(defaultHeadlineFor(company.business_type));
      setSubline(defaultSublineFor(company.business_type));
      setCopied(false);
    }
  }, [isOpen, company?.slug, company?.business_type]);

  if (!isOpen || !company || !company.slug) return null;

  const publicUrl = `${window.location.origin}/loja/${encodeURIComponent(company.slug)}`;
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=420x420&margin=12&data=${encodeURIComponent(publicUrl)}`;
  const accent = resolveAccentColor(company.primary_color);
  const instagramHandle = (company.instagram_url || "").trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "@").replace(/\/$/, "");

  function handleCopyLink() {
    navigator.clipboard?.writeText(publicUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function handlePrint() {
    const isCompact = sizeMode === "compact";
    const win = window.open("", "_blank", "width=850,height=1050");
    if (!win) {
      dialog.toast({
        title: "Pop-up bloqueado",
        message: "Permita pop-ups no navegador para abrir a impressão da placa.",
        tone: "warning",
      });
      return;
    }

    const logoHtml = company.logo_url
      ? `<img src="${escapeHtml(company.logo_url)}" alt="Logo" style="width:${isCompact ? "56px" : "80px"};height:${isCompact ? "56px" : "80px"};border-radius:18px;object-fit:cover;border:3px solid rgba(255,255,255,0.45);box-shadow:0 8px 20px rgba(0,0,0,0.2);" />`
      : "";

    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8" />
  <title>Placa QR Code — ${escapeHtml(company.name)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: 'Segoe UI', Arial, sans-serif; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { background: #f1f5f9; display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 20px; }
    .card {
      width: ${isCompact ? "135mm" : "185mm"};
      background: #ffffff;
      border-radius: 26px;
      overflow: hidden;
      border: 3px solid ${accent};
      box-shadow: 0 20px 50px rgba(15, 23, 42, 0.14);
      text-align: center;
    }
    .header {
      background: ${accent};
      color: #ffffff;
      padding: ${isCompact ? "22px 20px" : "34px 28px"};
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }
    .company-name { font-size: ${isCompact ? "24px" : "34px"}; font-weight: 900; letter-spacing: -0.5px; }
    .tagline { font-size: ${isCompact ? "12px" : "15px"}; opacity: 0.92; max-width: 90%; }
    .body { padding: ${isCompact ? "22px 20px" : "34px 32px"}; }
    .headline {
      display: inline-block;
      background: #0f172a;
      color: #ffffff;
      font-size: ${isCompact ? "14px" : "20px"};
      font-weight: 900;
      letter-spacing: 0.5px;
      padding: ${isCompact ? "8px 18px" : "12px 26px"};
      border-radius: 999px;
      margin-bottom: 12px;
    }
    .subline { color: #475569; font-size: ${isCompact ? "12px" : "15px"}; line-height: 1.5; max-width: 85%; margin: 0 auto 20px; }
    .qr-box {
      display: inline-block;
      padding: ${isCompact ? "14px" : "20px"};
      background: #ffffff;
      border: 4px solid ${accent};
      border-radius: 24px;
      box-shadow: 0 12px 30px rgba(15, 23, 42, 0.08);
    }
    .qr-box img { width: ${isCompact ? "190px" : "280px"}; height: ${isCompact ? "190px" : "280px"}; display: block; }
    .steps {
      margin-top: 22px;
      display: flex;
      justify-content: center;
      gap: 12px;
      flex-wrap: wrap;
      font-size: ${isCompact ? "11px" : "13px"};
      font-weight: 700;
      color: #334155;
    }
    .step { background: #f8fafc; border: 1px solid #e2e8f0; padding: 7px 13px; border-radius: 999px; }
    .footer {
      background: #0f172a;
      color: #e2e8f0;
      padding: ${isCompact ? "14px 18px" : "20px 24px"};
      font-size: ${isCompact ? "11px" : "13px"};
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .contacts { font-weight: 800; color: #ffffff; font-size: ${isCompact ? "12px" : "15px"}; }
    .powered { font-size: 10px; color: #94a3b8; }
    @media print {
      body { background: #ffffff; padding: 0; }
      .card { box-shadow: none; margin: auto; }
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      ${logoHtml}
      <div class="company-name">${escapeHtml(company.name)}</div>
      ${company.tagline ? `<div class="tagline">${escapeHtml(company.tagline)}</div>` : ""}
    </div>
    <div class="body">
      <div class="headline">${escapeHtml(headline)}</div>
      <p class="subline">${escapeHtml(subline)}</p>
      <div class="qr-box">
        <img src="${qrSrc}" alt="QR Code" />
      </div>
      <div class="steps">
        <span class="step">1️⃣ Abra a câmera do celular</span>
        <span class="step">2️⃣ Aponte para o QR Code</span>
        <span class="step">3️⃣ Pronto! Acesse na hora</span>
      </div>
    </div>
    <div class="footer">
      <div class="contacts">
        ${company.phone ? `📱 WhatsApp: ${escapeHtml(company.phone)}` : ""}
        ${company.phone && instagramHandle ? "  •  " : ""}
        ${instagramHandle ? `📸 ${escapeHtml(instagramHandle)}` : ""}
      </div>
      <div style="font-size:11px;color:#cbd5e1;">${escapeHtml(publicUrl)}</div>
      <div class="powered">Tecnologia CiberCosmos IA</div>
    </div>
  </div>
  <script>
    window.onload = function() { setTimeout(function() { window.print(); }, 450); };
  </script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  return (
    <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <QrCode className="w-5 h-5 text-blue-600" /> Placa QR Code Pronta para Imprimir
            </h3>
            <p className="text-xs text-slate-500">
              Imprima em A4 (ou salve em PDF) para colocar no balcão, mesas, recepção ou sacolas!
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          {/* Controles */}
          <div className="md:col-span-5 space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Formato da Placa</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSizeMode("a4")}
                  className={`py-2 px-3 rounded-xl text-xs font-extrabold border cursor-pointer transition ${
                    sizeMode === "a4"
                      ? "bg-blue-50 border-blue-500 text-blue-800"
                      : "bg-white border-slate-200 text-slate-600"
                  }`}
                >
                  📄 Balcão / A4
                </button>
                <button
                  type="button"
                  onClick={() => setSizeMode("compact")}
                  className={`py-2 px-3 rounded-xl text-xs font-extrabold border cursor-pointer transition ${
                    sizeMode === "compact"
                      ? "bg-blue-50 border-blue-500 text-blue-800"
                      : "bg-white border-slate-200 text-slate-600"
                  }`}
                >
                  🪧 Mesa / Compacta
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Título em Destaque</label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-500 mb-1.5">Texto de Chamada</label>
              <textarea
                rows={3}
                value={subline}
                onChange={(e) => setSubline(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs outline-none resize-none"
              />
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <p className="text-[11px] font-bold text-slate-500 uppercase">Link do QR Code</p>
              <p className="text-[11px] font-mono text-slate-700 break-all">{publicUrl}</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="flex-1 py-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-700 flex items-center justify-center gap-1 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? "Copiado!" : "Copiar Link"}
                </button>
                <a
                  href={publicUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="py-1.5 px-2.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[11px] font-bold text-slate-700 flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" /> Abrir
                </a>
              </div>
            </div>

            <button
              type="button"
              onClick={handlePrint}
              className="w-full py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-sm shadow-lg flex items-center justify-center gap-2 cursor-pointer transition"
            >
              <Printer className="w-4 h-4" /> Imprimir / Salvar em PDF
            </button>
          </div>

          {/* Prévia ao vivo da placa */}
          <div className="md:col-span-7 flex justify-center">
            <div
              style={{ borderColor: accent }}
              className="w-full max-w-sm bg-white rounded-3xl overflow-hidden border-2 shadow-xl text-center"
            >
              <div style={{ backgroundColor: accent }} className="text-white p-5 flex flex-col items-center gap-2">
                {company.logo_url && (
                  <img
                    src={company.logo_url}
                    alt="Logo"
                    className="w-12 h-12 rounded-xl object-cover border-2 border-white/40 shadow"
                  />
                )}
                <p className="text-xl font-black tracking-tight">{company.name}</p>
                {company.tagline && <p className="text-[11px] text-white/90 line-clamp-2">{company.tagline}</p>}
              </div>

              <div className="p-5 space-y-3">
                <span className="inline-block px-3.5 py-1.5 rounded-full bg-slate-900 text-white text-[11px] font-black tracking-wide">
                  {headline}
                </span>
                <p className="text-xs text-slate-600 leading-relaxed">{subline}</p>
                <div
                  style={{ borderColor: accent }}
                  className="inline-block p-3 rounded-2xl border-2 bg-white shadow-sm"
                >
                  <img src={qrSrc} alt="QR Code" className="w-44 h-44 block" />
                </div>
                <div className="flex flex-wrap justify-center gap-1.5 text-[10px] font-bold text-slate-600 pt-1">
                  <span className="px-2 py-1 rounded-full bg-slate-100">1️⃣ Câmera</span>
                  <span className="px-2 py-1 rounded-full bg-slate-100">2️⃣ Aponte</span>
                  <span className="px-2 py-1 rounded-full bg-slate-100">3️⃣ Acesse</span>
                </div>
              </div>

              <div className="bg-slate-900 text-slate-200 px-4 py-3 text-[11px] space-y-0.5">
                <p className="font-bold text-white">
                  {company.phone ? `📱 ${company.phone}` : ""}
                  {company.phone && instagramHandle ? " • " : ""}
                  {instagramHandle ? `📸 ${instagramHandle}` : ""}
                </p>
                <p className="text-[10px] text-slate-400">Tecnologia CiberCosmos IA</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
