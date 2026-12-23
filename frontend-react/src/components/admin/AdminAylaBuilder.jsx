import { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Send,
  X,
  Mic,
  MicOff,
  ExternalLink,
  CheckCircle2,
  Loader2,
  Wand2,
} from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "../../services/api";

function getQuickPrompts(businessType) {
  if (businessType === "clinic") {
    return [
      "Muda o visual pro Layout Editorial e coloca aviso de Wi-Fi e Pix na faixa da TV",
      "Adiciona Consulta Clínica Geral R$ 180 e Hemograma Completo R$ 45",
      "Adiciona a Dra. Ana Paula, Pediatra CRM-MT 3210, atende seg a sex das 8h às 17h",
    ];
  }
  if (businessType === "workshop") {
    return [
      "Adiciona Troca de Óleo R$ 190, Alinhamento 3D R$ 120 e Scanner OBD-II R$ 90",
      "Muda pro Modo Escuro com cor âmbar e Layout Editorial",
      "Cria promoção Combo Revisão + Alinhamento por R$ 249",
    ];
  }
  return [
    "Muda pro Modo Escuro, cor âmbar e Layout Capa Impacto",
    "Adiciona X-Burger Artesanal R$ 28, Batata Frita R$ 18 e Refrigerante Lata R$ 7",
    "Cria promoção Combo Casal por R$ 59 e cupom BEMVINDO10 com 10% de desconto",
  ];
}

export default function AdminAylaBuilder({
  slug,
  companyName,
  businessType = "delivery",
  onCompanyUpdated,
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);

  const recognitionRef = useRef(null);
  const bottomRef = useRef(null);

  useEffect(() => {
    setMessages([
      {
        sender: "ai",
        text: `Olá! Eu sou a **Ayla Construtora** ✨\nMe diga (por texto ou pelo microfone) o que você quer montar ou mudar em **${
          companyName || slug
        }** — produtos, preços, horários, cores, modo escuro, layout, promoções, equipe ou avisos da TV — que eu adiciono e já deixo **tudo salvo** pra você testar!`,
        changes: [],
      },
    ]);
  }, [slug, companyName]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen]);

  useEffect(() => {
    return () => stopListening();
  }, []);

  function stopListening() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    setListening(false);
  }

  function handleToggleMic() {
    if (listening) {
      stopListening();
      return;
    }
    const SpeechRec =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      alert(
        "Seu navegador não suporta microfone. Use Chrome, Edge ou Safari, ou digite o que deseja alterar."
      );
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = "pt-BR";
      rec.interimResults = true;
      rec.continuous = false;
      let finalTranscript = "";

      rec.onstart = () => setListening(true);
      rec.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const t = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalTranscript += t;
          else interim += t;
        }
        setInput((finalTranscript || interim).trim());
      };
      rec.onerror = () => {
        setListening(false);
        recognitionRef.current = null;
      };
      rec.onend = () => {
        setListening(false);
        recognitionRef.current = null;
        if (finalTranscript.trim()) {
          sendInstruction(finalTranscript.trim());
          setInput("");
        }
      };
      recognitionRef.current = rec;
      rec.start();
    } catch {
      setListening(false);
    }
  }

  async function sendInstruction(rawText) {
    const text = (rawText ?? input).trim();
    if (!text || !slug || loading) return;

    const historyPayload = messages.slice(-8).map((m) => ({
      sender: m.sender === "ai" ? "assistant" : "user",
      text: m.text,
    }));

    setMessages((prev) => [...prev, { sender: "user", text }]);
    if (rawText === undefined) setInput("");
    setLoading(true);

    try {
      const res = await fetch(
        `${API_BASE_URL}/companies/${encodeURIComponent(slug)}/ai-builder`,
        {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({ message: text, history: historyPayload }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            sender: "ai",
            text:
              data.detail ||
              "Não consegui aplicar agora. Tente novamente em instantes!",
            changes: [],
          },
        ]);
      } else {
        const changes = Array.isArray(data.applied_changes)
          ? data.applied_changes
          : [];
        setMessages((prev) => [
          ...prev,
          {
            sender: "ai",
            text: data.reply || "Alterações salvas com sucesso!",
            changes,
          },
        ]);
        if (data.company && onCompanyUpdated) {
          onCompanyUpdated(data.company);
        }
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          sender: "ai",
          text: "Erro de conexão ao falar com a Ayla Construtora.",
          changes: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function renderFormatted(text) {
    const parts = String(text || "").split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return (
          <strong key={i} className="font-bold text-white">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <span key={i}>{part}</span>;
    });
  }

  if (!slug) return null;

  const quickPrompts = getQuickPrompts(businessType);
  const publicStoreUrl = `/loja/${encodeURIComponent(slug)}`;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end">
      {isOpen && (
        <div className="mb-3 w-[calc(100vw-1.5rem)] sm:w-[420px] max-w-[420px] max-h-[80vh] bg-slate-950 text-white border-2 border-emerald-500/45 rounded-3xl shadow-2xl shadow-black/70 flex flex-col overflow-hidden">
          {/* Cabeçalho */}
          <div className="px-4 py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/media/ayla-avatar.jpg"
                alt="Ayla Construtora"
                className="w-10 h-10 rounded-full object-cover border-2 border-white/70 shadow shrink-0"
              />
              <div className="min-w-0">
                <p className="font-black text-sm text-white leading-tight truncate flex items-center gap-1">
                  <Wand2 className="w-3.5 h-3.5 shrink-0" /> Ayla Construtora (IA)
                </p>
                <p className="text-[11px] font-semibold text-emerald-100 truncate">
                  Editando: {companyName || slug} • Salva automático
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                stopListening();
                setIsOpen(false);
              }}
              className="p-1.5 rounded-xl hover:bg-black/20 text-white cursor-pointer"
              aria-label="Fechar Ayla Construtora"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Conversa */}
          <div className="p-4 space-y-3 h-[min(46vh,360px)] overflow-y-auto bg-slate-950">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${
                  m.sender === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap ${
                    m.sender === "user"
                      ? "bg-emerald-500 text-slate-950 font-semibold rounded-br-sm"
                      : "bg-slate-900 text-slate-200 border border-slate-800 rounded-bl-sm"
                  }`}
                >
                  {m.sender === "ai" ? renderFormatted(m.text) : m.text}
                </div>

                {m.sender === "ai" && m.changes && m.changes.length > 0 && (
                  <div className="mt-2 max-w-[90%] rounded-2xl bg-emerald-500/12 border border-emerald-500/35 p-3 space-y-2">
                    <p className="text-[11px] font-extrabold text-emerald-300 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Salvo automaticamente no site:
                    </p>
                    <ul className="space-y-0.5 text-[11px] text-emerald-100/90">
                      {m.changes.map((ch, i) => (
                        <li key={i}>• {ch}</li>
                      ))}
                    </ul>
                    <a
                      href={publicStoreUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-[11px] shadow transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> Testar meu site agora
                    </a>
                  </div>
                )}
              </div>
            ))}

            {messages.length === 1 && (
              <div className="pt-1 space-y-1.5">
                <p className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-emerald-400" /> Exemplos do que você pode pedir:
                </p>
                <div className="flex flex-col gap-1.5">
                  {quickPrompts.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendInstruction(q)}
                      disabled={loading}
                      className="text-left text-[11px] font-semibold px-3 py-2 rounded-xl bg-slate-900 hover:bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 transition cursor-pointer"
                    >
                      "{q}"
                    </button>
                  ))}
                </div>
              </div>
            )}

            {loading && (
              <div className="inline-flex items-center gap-2 text-xs text-emerald-300 bg-slate-900 border border-slate-800 px-3.5 py-2 rounded-2xl">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Ayla montando e salvando no seu site...</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Entrada texto + microfone */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              stopListening();
              sendInstruction();
            }}
            className="p-3 bg-slate-900 border-t border-slate-800 flex items-center gap-2"
          >
            <button
              type="button"
              onClick={handleToggleMic}
              disabled={loading}
              className={`p-2.5 rounded-xl font-bold transition cursor-pointer ${
                listening
                  ? "bg-rose-600 text-white animate-pulse"
                  : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
              }`}
              title={listening ? "Parar microfone" : "Ditar o que quer montar/alterar"}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                listening
                  ? "🎙️ Pode falar o que deseja mudar..."
                  : "Peça pra Ayla montar ou editar seu site..."
              }
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 outline-none text-xs sm:text-sm text-white"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="p-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black transition cursor-pointer"
              aria-label="Enviar pedido para Ayla"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* Botão Flutuante Ayla Construtora */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="group flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs sm:text-sm shadow-2xl shadow-emerald-500/35 transition cursor-pointer"
      >
        <span className="relative shrink-0">
          <img
            src="/media/ayla-avatar.jpg"
            alt="Ayla Construtora"
            className="w-9 h-9 rounded-full object-cover border-2 border-slate-950/70 shadow"
          />
          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-200 border-2 border-slate-950 animate-pulse" />
        </span>
        <span className="flex items-center gap-1">
          <Wand2 className="w-3.5 h-3.5" />
          {isOpen ? "Fechar Ayla" : "Ayla Construtora"}
        </span>
      </button>
    </div>
  );
}
