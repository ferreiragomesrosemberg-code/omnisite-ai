import { useEffect, useRef, useState } from "react";
import { Send, Sparkles, Square, Volume2, VolumeX, X, ArrowDownRight, Mic, MicOff, Video, VideoOff } from "lucide-react";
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
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [showLiveStage, setShowLiveStage] = useState(true);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);
  const recognitionRef = useRef(null);
  const messagesEndRef = useRef(null);
  const talkingVideoRef = useRef(null);
  const isSpeaking = speakingIdx !== null;

  useEffect(() => {
    const vid = talkingVideoRef.current;
    if (!vid) return;
    if (isSpeaking) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [isSpeaking, isOpen, showLiveStage]);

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
        const replyText = data.reply || "";
        let newIdx = 0;
        setMessages((prev) => {
          newIdx = prev.length;
          return [...prev, { sender: "ai", text: replyText }];
        });
        if (autoSpeak && replyText) {
          setTimeout(() => speakText(newIdx, replyText), 40);
        }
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
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  const next = !autoSpeak;
                  setAutoSpeak(next);
                  if (!next) stopAudio();
                }}
                className={`p-1.5 rounded-xl transition cursor-pointer ${
                  autoSpeak ? "bg-black/20 text-white" : "hover:bg-black/15 text-emerald-100/75"
                }`}
                title={autoSpeak ? "Voz automática ativada (clique p/ silenciar)" : "Ativar voz automática da Ayla"}
                aria-label="Alternar voz automática"
              >
                {autoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setShowLiveStage((prev) => !prev)}
                className={`p-1.5 rounded-xl transition cursor-pointer ${
                  showLiveStage ? "bg-black/20 text-white" : "hover:bg-black/15 text-emerald-100/75"
                }`}
                title={showLiveStage ? "Recolher avatar ao vivo" : "Mostrar avatar ao vivo da Ayla"}
                aria-label="Alternar avatar ao vivo"
              >
                {showLiveStage ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopAudio();
                  stopListening();
                  setIsOpen(false);
                }}
                className="p-1.5 rounded-xl hover:bg-black/15 text-white transition cursor-pointer"
                aria-label="Fechar chat"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Palco Ao Vivo da Ayla (Avatar Interativo por Voz — Estilo Ficção Científica!) */}
          {showLiveStage && (
            <div className="px-4 py-3 bg-gradient-to-b from-slate-900 to-slate-950 border-b border-slate-800/90 flex items-center gap-3.5">
              <div
                onClick={() => (isSpeaking ? stopAudio() : handleToggleMic())}
                title={isSpeaking ? "Clique para pausar a fala" : "Clique para falar com a Ayla"}
                className={`relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden shrink-0 cursor-pointer transition-all duration-300 ${
                  listening
                    ? "ring-3 ring-rose-500 shadow-lg shadow-rose-500/30"
                    : isSpeaking
                    ? "ring-3 ring-emerald-400 shadow-lg shadow-emerald-500/35"
                    : loading
                    ? "ring-2 ring-cyan-400 shadow-md shadow-cyan-500/25"
                    : "ring-2 ring-emerald-500/40 shadow-md"
                }`}
              >
                {/* Loop Calmo (Piscando & Sorrindo) */}
                <video
                  src="/media/ayla-idle-loop.mp4"
                  poster="/media/ayla-avatar.jpg"
                  autoPlay
                  loop
                  muted
                  playsInline
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                    isSpeaking ? "opacity-0" : "opacity-100"
                  }`}
                />
                {/* Loop Falando & Gesticulando */}
                <video
                  ref={talkingVideoRef}
                  src="/media/ayla-talking-loop.mp4"
                  loop
                  muted
                  playsInline
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
                    isSpeaking ? "opacity-100" : "opacity-0"
                  }`}
                />
                {/* Ondinhas de voz neon na base quando está falando */}
                {isSpeaking && (
                  <div className="absolute bottom-1.5 inset-x-2 py-1 px-2 rounded-full bg-slate-950/75 backdrop-blur-xs flex items-center justify-center gap-1">
                    {[0, 1, 2, 3, 4, 5, 6].map((b) => (
                      <span
                        key={b}
                        className="w-1 rounded-full bg-emerald-400 animate-pulse"
                        style={{
                          height: `${b % 2 === 0 ? 12 : 7}px`,
                          animationDelay: `${b * 90}ms`,
                          animationDuration: "520ms",
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="flex-1 min-w-0 space-y-2">
                <div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider ${
                      listening
                        ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                        : isSpeaking
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        : loading
                        ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40"
                        : "bg-slate-800 text-slate-300 border border-slate-700"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        listening
                          ? "bg-rose-400 animate-ping"
                          : isSpeaking
                          ? "bg-emerald-400 animate-pulse"
                          : loading
                          ? "bg-cyan-400 animate-bounce"
                          : "bg-emerald-400"
                      }`}
                    />
                    {listening
                      ? "Ouvindo você..."
                      : isSpeaking
                      ? "Ayla falando..."
                      : loading
                      ? "Pensando..."
                      : "Pronta pra conversar"}
                  </span>
                  <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                    {listening
                      ? "Pode falar sua dúvida normalmente no microfone!"
                      : isSpeaking
                      ? "Clique em Parar ou pergunte algo novo a qualquer momento."
                      : "Aperte Falar e converse por voz com a Ayla ao vivo!"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    disabled={loading}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1.5 transition cursor-pointer ${
                      listening
                        ? "bg-rose-600 hover:bg-rose-500 text-white shadow"
                        : "bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow"
                    }`}
                  >
                    {listening ? (
                      <>
                        <MicOff className="w-3.5 h-3.5" /> Parar
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5" /> Falar com Ayla
                      </>
                    )}
                  </button>
                  {isSpeaking && (
                    <button
                      type="button"
                      onClick={stopAudio}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Square className="w-3 h-3 fill-current" /> Silenciar
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Mensagens */}
          <div className={`p-3.5 sm:p-4 space-y-3 ${showLiveStage ? "h-[min(32vh,225px)]" : "h-[min(45vh,340px)]"} overflow-y-auto bg-slate-950/90`}>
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
                <span>Ayla pensando...</span>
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
