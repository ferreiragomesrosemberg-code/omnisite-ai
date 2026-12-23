import { useEffect, useRef, useState } from "react";
import { Bot, MessageCircle, Send, Sparkles, Square, Volume2, X, ArrowDownRight, Mic, MicOff } from "lucide-react";
import { API_BASE_URL } from "../services/api";

const QUICK_QUESTIONS = [
  "Quanto custa e tem comissão?",
  "Funciona pra clínica ou barbearia?",
  "Como funciona o WhatsApp e o QR GPS?",
  "Vocês têm acesso ao meu relatório de vendas?",
];

export default function SalesChatWidget() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([
    {
      sender: "ai",
      text: "Olá! Eu sou a **Ayla**, consultora virtual da **CiberCosmos IA**. Posso tirar dúvidas sobre preços, Delivery, Clínicas, Oficinas, WhatsApp por áudio/foto, Modo TV e segurança. Como posso te ajudar?",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [speakingIdx, setSpeakingIdx] = useState(null);
  const [listening, setListening] = useState(false);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);
  const recognitionRef = useRef(null);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen]);

  useEffect(() => {
    return () => {
      stopAudio();
      stopListening();
    };
  }, []);

  function stopListening() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignora erro se já parado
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
    stopAudio();
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      alert("Seu navegador não suporta ditado por voz. Use Chrome, Edge ou Safari, ou digite sua dúvida.");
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
          if (event.results[i].isFinal) {
            finalTranscript += t;
          } else {
            interim += t;
          }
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
          sendMessage(finalTranscript.trim());
          setInput("");
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setListening(false);
    }
  }

  function stopAudio() {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingIdx(null);
  }

  async function speakText(idx, text) {
    if (speakingIdx === idx) {
      stopAudio();
      return;
    }
    stopAudio();
    setSpeakingIdx(idx);
    const clean = String(text || "").replace(/\*\*/g, "").trim();
    if (!clean) {
      setSpeakingIdx(null);
      return;
    }
    try {
      const res = await fetch(`${API_BASE_URL}/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean }),
      });
      if (!res.ok) throw new Error("TTS indisponível");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => stopAudio();
      audio.onerror = () => stopAudio();
      await audio.play();
    } catch {
      if ("speechSynthesis" in window) {
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = "pt-BR";
        utter.onend = () => setSpeakingIdx(null);
        utter.onerror = () => setSpeakingIdx(null);
        window.speechSynthesis.speak(utter);
      } else {
        setSpeakingIdx(null);
      }
    }
  }

  async function sendMessage(rawText) {
    const userMsg = (rawText ?? input).trim();
    if (!userMsg || loading) return;

    const historyPayload = messages.slice(-8).map((m) => ({
      sender: m.sender === "ai" ? "assistant" : "user",
      text: m.text,
    }));

    setMessages((prev) => [...prev, { sender: "user", text: userMsg }]);
    if (rawText === undefined) setInput("");
    setLoading(true);

    try {
      const res = await fetch(`${API_BASE_URL}/sales-chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: userMsg, history: historyPayload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          { sender: "ai", text: data.detail || "Tive uma instabilidade rapidinha. Tente novamente!" },
        ]);
      } else {
        setMessages((prev) => [...prev, { sender: "ai", text: data.reply }]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { sender: "ai", text: "Erro de conexão. Tente novamente ou preencha o formulário de 15 dias grátis!" },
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

  function goToTrialForm() {
    setIsOpen(false);
    const el = document.getElementById("teste-gratis");
    if (el) el.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <div className="fixed bottom-4 right-3 sm:bottom-5 sm:right-5 z-50 flex flex-col items-end">
      {isOpen && (
        <div className="mb-3 w-[calc(100vw-1.5rem)] sm:w-[390px] max-w-[390px] max-h-[78vh] bg-slate-900 border border-slate-700 rounded-3xl shadow-2xl shadow-black/60 flex flex-col overflow-hidden">
          {/* Cabeçalho */}
          <div className="px-4 py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 text-slate-950 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <img
                src="/media/ayla-avatar.jpg"
                alt="Ayla — CiberCosmos IA"
                className="w-10 h-10 rounded-full object-cover border-2 border-white/60 shadow shrink-0"
              />
              <div>
                <p className="font-black text-sm text-white leading-tight">Ayla • CiberCosmos IA</p>
                <p className="text-[11px] font-semibold text-emerald-100 flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-200 inline-block animate-pulse" /> Online agora • Teste ao vivo
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                stopAudio();
                setIsOpen(false);
              }}
              className="p-1.5 rounded-xl hover:bg-black/15 text-white transition cursor-pointer"
              aria-label="Fechar chat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Mensagens */}
          <div className="p-3.5 sm:p-4 space-y-3 h-[min(45vh,340px)] overflow-y-auto bg-slate-950/90">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex flex-col ${m.sender === "user" ? "items-end" : "items-start"}`}>
                <div
                  className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap ${
                    m.sender === "user"
                      ? "bg-emerald-500 text-slate-950 font-semibold rounded-br-sm"
                      : "bg-slate-800/90 text-slate-200 border border-slate-700/80 rounded-bl-sm"
                  }`}
                >
                  {m.sender === "ai" ? renderFormatted(m.text) : m.text}
                </div>
                {m.sender === "ai" && (
                  <button
                    type="button"
                    onClick={() => speakText(idx, m.text)}
                    className={`mt-1 inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full transition cursor-pointer ${
                      speakingIdx === idx
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "text-slate-400 hover:text-emerald-300"
                    }`}
                  >
                    {speakingIdx === idx ? (
                      <>
                        <Square className="w-3 h-3 fill-current" /> Parar voz
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3 h-3" /> Ouvir resposta
                      </>
                    )}
                  </button>
                )}
              </div>
            ))}

            {messages.length === 1 && (
              <div className="pt-1 space-y-1.5">
                <p className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-emerald-400" /> Perguntas rápidas (clique pra testar):
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_QUESTIONS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => sendMessage(q)}
                      disabled={loading}
                      className="text-left text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 transition cursor-pointer"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {loading && (
              <div className="inline-flex items-center gap-2 text-xs text-slate-400 bg-slate-800/70 px-3 py-2 rounded-2xl">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-bounce" />
                <span>Consultor IA digitando...</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Atalho pro formulário + Campo de envio */}
          <div className="px-3 py-2 bg-slate-900 border-t border-slate-800 space-y-2">
            <button
              type="button"
              onClick={goToTrialForm}
              className="w-full py-1.5 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <ArrowDownRight className="w-3.5 h-3.5" /> Quero meus 15 dias grátis agora
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                stopListening();
                sendMessage();
              }}
              className="flex items-center gap-2"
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
                title={listening ? "Parar microfone" : "Falar dúvida por voz"}
                aria-label="Falar pelo microfone"
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={listening ? "🎙️ Pode falar agora..." : "Pergunte ou clique no microfone..."}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 outline-none text-xs sm:text-sm text-white"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="p-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold transition cursor-pointer"
                aria-label="Enviar mensagem"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Botão Flutuante com o rosto real da Ayla */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="group flex items-center gap-2.5 pl-1.5 pr-5 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm shadow-2xl shadow-emerald-500/30 transition cursor-pointer"
      >
        <span className="relative shrink-0">
          <img
            src="/media/ayla-avatar.jpg"
            alt="Ayla"
            className="w-10 h-10 rounded-full object-cover border-2 border-slate-950/70 shadow"
          />
          <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-300 border-2 border-slate-950 animate-pulse" />
        </span>
        <span>{isOpen ? "Fechar chat da Ayla" : "Fale com a Ayla (IA)"}</span>
      </button>
    </div>
  );
}
