import { useEffect, useRef, useState } from "react";
import {
  Send,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
  ArrowDownRight,
  Mic,
  MicOff,
  Video,
  VideoOff,
  Maximize2,
  Minimize2,
  Loader2,
} from "lucide-react";
import { API_BASE_URL } from "../services/api";
import { playHologramChime } from "../utils/hologramFx";
import { useDialog } from "./ui/DialogProvider";

const QUICK_QUESTIONS = [
  "Quanto custa e tem comissão?",
  "Funciona pra clínica ou oficina?",
  "Como funciona o WhatsApp e o Modo TV?",
  "Vocês têm acesso ao meu relatório de vendas?",
];

const HOLOGRAM_MASK = {
  WebkitMaskImage:
    "radial-gradient(ellipse 84% 90% at 50% 44%, black 58%, transparent 100%)",
  maskImage:
    "radial-gradient(ellipse 84% 90% at 50% 44%, black 58%, transparent 100%)",
};

export default function SalesChatWidget() {
  const dialog = useDialog();
  const [isOpen, setIsOpen] = useState(false);
  const [viewMode, setViewMode] = useState("chat"); // "chat" | "stage"
  const [messages, setMessages] = useState([
    {
      sender: "ai",
      text: "Olá! Eu sou a **Ayla**, consultora virtual da **CiberCosmos IA**. Posso tirar dúvidas sobre preços, Delivery, Clínicas, Oficinas, WhatsApp por áudio/foto, Modo TV e segurança. Como posso te ajudar?",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingAudioIdx, setLoadingAudioIdx] = useState(null);
  const [speakingIdx, setSpeakingIdx] = useState(null);
  const [listening, setListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [showLiveStage, setShowLiveStage] = useState(true);
  const [isClosingStage, setIsClosingStage] = useState(false);

  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);
  const audioReqIdRef = useRef(0);
  const recognitionRef = useRef(null);
  const messagesEndRef = useRef(null);
  const talkingVideoRef = useRef(null);

  function closeStageSmoothly() {
    if (isClosingStage) return;
    stopAudio();
    stopListening();
    if (autoSpeak) playHologramChime("out");
    setIsClosingStage(true);
    setTimeout(() => {
      setIsOpen(false);
      setIsClosingStage(false);
    }, 480);
  }

  // Som sutil de ativação holográfica sempre que o Palco Tela Cheia abre
  useEffect(() => {
    if (isOpen && viewMode === "stage" && !isClosingStage) {
      if (autoSpeak) playHologramChime("in");
    }
  }, [isOpen, viewMode]);

  const isSpeaking = speakingIdx !== null;
  const isPreparingAudio = loadingAudioIdx !== null && !isSpeaking;

  // Sincronia exata: vídeo falando SÓ roda quando o áudio realmente começou a sair!
  useEffect(() => {
    const vid = talkingVideoRef.current;
    if (!vid) return;
    if (isSpeaking) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [isSpeaking, isOpen, viewMode, showLiveStage]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen, viewMode]);

  // Permite abrir a Ayla em Tela Cheia (Holograma) a partir de qualquer botão do site (ex: Hero)
  useEffect(() => {
    function handleOpenAyla(e) {
      const detail = e?.detail || {};
      const nextMode = detail.mode === "chat" ? "chat" : "stage";
      setViewMode(nextMode);
      setIsOpen(true);
      if (detail.prompt) {
        setTimeout(() => sendMessage(detail.prompt), 120);
      } else if (detail.startMic) {
        setTimeout(() => handleToggleMic(), 250);
      }
    }
    window.addEventListener("cibercosmos:open-ayla", handleOpenAyla);
    return () => window.removeEventListener("cibercosmos:open-ayla", handleOpenAyla);
  });

  // Tecla ESC fecha o modo tela cheia
  useEffect(() => {
    if (!isOpen || viewMode !== "stage") return;
    function onKey(e) {
      if (e.key === "Escape") {
        closeStageSmoothly();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, viewMode]);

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
      dialog.toast({
        title: "Microfone indisponível",
        message: "Seu navegador não suporta ditado por voz. Use Chrome, Edge ou Safari, ou digite sua dúvida.",
        tone: "warning",
      });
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
    audioReqIdRef.current += 1;
    if (audioRef.current) {
      audioRef.current.onplaying = null;
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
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
    setLoadingAudioIdx(null);
    setSpeakingIdx(null);
  }

  async function speakText(idx, text) {
    if (speakingIdx === idx || loadingAudioIdx === idx) {
      stopAudio();
      return;
    }
    stopAudio();
    const reqId = audioReqIdRef.current;
    const clean = String(text || "").replace(/\*\*/g, "").trim();
    if (!clean) return;

    // Enquanto gera/baixa o áudio no servidor, Ayla permanece CALMA (idle) com status "Preparando voz..."
    setLoadingAudioIdx(idx);

    try {
      const res = await fetch(`${API_BASE_URL}/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: clean }),
      });
      if (reqId !== audioReqIdRef.current) return;
      if (!res.ok) throw new Error("TTS indisponível");
      const blob = await res.blob();
      if (reqId !== audioReqIdRef.current) return;

      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;

      // SÓ ativa o vídeo da Ayla falando no exato instante em que o áudio começa a sair!
      audio.onplaying = () => {
        if (reqId !== audioReqIdRef.current) return;
        setLoadingAudioIdx(null);
        setSpeakingIdx(idx);
      };
      audio.onended = () => {
        if (reqId !== audioReqIdRef.current) return;
        stopAudio();
      };
      audio.onerror = () => {
        if (reqId !== audioReqIdRef.current) return;
        stopAudio();
      };

      await audio.play();
    } catch {
      if (reqId !== audioReqIdRef.current) return;
      if ("speechSynthesis" in window) {
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = "pt-BR";
        utter.onstart = () => {
          if (reqId !== audioReqIdRef.current) return;
          setLoadingAudioIdx(null);
          setSpeakingIdx(idx);
        };
        utter.onend = () => {
          if (reqId !== audioReqIdRef.current) return;
          setLoadingAudioIdx(null);
          setSpeakingIdx(null);
        };
        utter.onerror = () => {
          if (reqId !== audioReqIdRef.current) return;
          setLoadingAudioIdx(null);
          setSpeakingIdx(null);
        };
        window.speechSynthesis.speak(utter);
      } else {
        setLoadingAudioIdx(null);
        setSpeakingIdx(null);
      }
    }
  }

  async function sendMessage(rawText) {
    const userMsg = (rawText ?? input).trim();
    if (!userMsg || loading) return;

    stopAudio();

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
          {
            sender: "ai",
            text:
              data.detail || "Tive uma instabilidade rapidinha. Tente novamente!",
          },
        ]);
      } else {
        const replyText = data.reply || "";
        let newIdx = 0;
        setMessages((prev) => {
          newIdx = prev.length;
          return [...prev, { sender: "ai", text: replyText }];
        });
        if (autoSpeak && replyText) {
          setTimeout(() => speakText(newIdx, replyText), 30);
        }
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          sender: "ai",
          text: "Erro de conexão. Tente novamente ou preencha o formulário de 15 dias grátis!",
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

  function goToTrialForm() {
    stopAudio();
    stopListening();
    setIsOpen(false);
    const el = document.getElementById("teste-gratis");
    if (el) el.scrollIntoView({ behavior: "smooth" });
  }

  const statusLabel = listening
    ? "Ouvindo você..."
    : isSpeaking
    ? "Ayla falando ao vivo"
    : isPreparingAudio
    ? "Preparando voz..."
    : loading
    ? "Pensando..."
    : "Pronta pra conversar";

  // =========================================================================
  // MODO TELA CHEIA / HOLOGRAMA NA TELA (Estilo Filme de Ficção Científica!)
  // =========================================================================
  if (isOpen && viewMode === "stage") {
    return (
      <div
        className={`fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-xl flex flex-col overflow-hidden ${
          isClosingStage ? "ayla-backdrop-out" : "ayla-backdrop-in"
        }`}
        role="dialog"
        aria-modal="true"
        aria-label="Conversar ao vivo na tela com a Ayla"
      >
        {/* Fundo holográfico radial sutil */}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(6,182,212,0.16),_transparent_62%)]" />

        {/* Barra superior minimalista */}
        <div className="relative z-10 max-w-6xl w-full mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between border-b border-slate-800/70">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <div>
              <p className="font-black text-sm sm:text-base text-white leading-tight">
                Ayla • Assistente IA na Tela
              </p>
              <p className="text-[11px] font-semibold text-emerald-300/90">
                CiberCosmos IA • Conversa ao vivo por voz e texto
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => {
                const next = !autoSpeak;
                setAutoSpeak(next);
                if (!next) stopAudio();
              }}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                autoSpeak
                  ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                  : "bg-slate-900 border-slate-700 text-slate-400"
              }`}
              title="Alternar voz automática"
            >
              {autoSpeak ? (
                <>
                  <Volume2 className="w-4 h-4" />{" "}
                  <span className="hidden sm:inline">Voz ligada</span>
                </>
              ) : (
                <>
                  <VolumeX className="w-4 h-4" />{" "}
                  <span className="hidden sm:inline">Voz mutada</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => setViewMode("chat")}
              className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
              title="Minimizar para o chat no canto"
            >
              <Minimize2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Chat compacto</span>
            </button>

            <button
              type="button"
              onClick={closeStageSmoothly}
              className="p-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 transition cursor-pointer"
              aria-label="Fechar"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Palco Central: Ayla solta na tela + Conversa ao vivo */}
        <div className="relative z-10 flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center overflow-y-auto">
          {/* Coluna da Ayla de CORPO INTEIRO (solta na tela, sem caixa!) */}
          <div className="lg:col-span-5 flex flex-col items-center justify-center">
            <div className="relative w-[205px] h-[430px] sm:w-[255px] sm:h-[530px] flex items-center justify-center">
              {/* Halo holográfico atrás da Ayla que reage ao estado */}
              <div
                className={`pointer-events-none absolute inset-x-4 inset-y-10 rounded-full blur-3xl transition-all duration-500 ${
                  listening
                    ? "bg-rose-500/35 scale-110"
                    : isSpeaking
                    ? "bg-cyan-400/35 scale-110"
                    : isPreparingAudio || loading
                    ? "bg-cyan-400/30 scale-105"
                    : "bg-cyan-500/20 scale-100"
                }`}
              />

              {/* Vídeo Idle CORPO INTEIRO 100% TRANSPARENTE + Materialização Holográfica */}
              <div
                className={`absolute inset-0 ${
                  isClosingStage ? "ayla-beam-out" : "ayla-beam-in"
                }`}
              >
                <video
                  preload="auto"
                  autoPlay
                  loop
                  muted
                  playsInline
                  className={`absolute inset-0 w-full h-full object-contain drop-shadow-[0_14px_30px_rgba(6,182,212,0.3)] transition-opacity duration-200 ${
                    isSpeaking ? "opacity-0" : "opacity-100"
                  }`}
                >
                  <source src="/media/ayla-fullbody-idle.webm?v=2" type="video/webm" />
                  <source src="/media/ayla-fullbody-idle.mp4?v=2" type="video/mp4" />
                </video>

                {/* Vídeo Falando & Gesticulando CORPO INTEIRO 100% TRANSPARENTE */}
                <video
                  ref={talkingVideoRef}
                  preload="auto"
                  loop
                  muted
                  playsInline
                  className={`absolute inset-0 w-full h-full object-contain drop-shadow-[0_16px_34px_rgba(6,182,212,0.45)] transition-opacity duration-200 ${
                    isSpeaking ? "opacity-100" : "opacity-0"
                  }`}
                >
                  <source src="/media/ayla-fullbody-talking.webm" type="video/webm" />
                  <source src="/media/ayla-fullbody-talking.mp4" type="video/mp4" />
                </video>
              </div>

              {/* Cone de luz holográfica vertical envolvendo a Ayla durante a materialização */}
              {!isClosingStage && (
                <div className="pointer-events-none absolute bottom-1 left-1/2 w-56 h-[96%] bg-gradient-to-t from-cyan-400/35 via-cyan-300/12 to-transparent blur-md ayla-cone-glow" />
              )}

              {/* Feixe Laser Ciano varrendo dos pés à cabeça (e reverso ao fechar!) */}
              <div
                className={`pointer-events-none absolute left-1/2 w-56 h-1.5 rounded-full bg-gradient-to-r from-transparent via-cyan-200 to-transparent shadow-[0_0_26px_rgba(34,211,238,1)] ${
                  isClosingStage ? "ayla-scanline-out" : "ayla-scanline"
                }`}
              />

              {/* Partículas cósmicas subindo suavemente da base */}
              <div className="pointer-events-none absolute inset-x-4 bottom-2 h-56 overflow-hidden">
                {[
                  { left: "18%", delay: "0s", size: "w-1 h-1" },
                  { left: "34%", delay: "0.9s", size: "w-1.5 h-1.5" },
                  { left: "52%", delay: "1.6s", size: "w-1 h-1" },
                  { left: "69%", delay: "0.4s", size: "w-1.5 h-1.5" },
                  { left: "82%", delay: "2.1s", size: "w-1 h-1" },
                ].map((pt, i) => (
                  <span
                    key={i}
                    style={{ left: pt.left, animationDelay: pt.delay }}
                    className={`ayla-particle absolute bottom-0 rounded-full bg-cyan-300/80 shadow-[0_0_8px_rgba(34,211,238,0.9)] ${pt.size}`}
                  />
                ))}
              </div>

              {/* Disco holográfico de projeção sob as botas (acende primeiro!) */}
              <div className="pointer-events-none absolute bottom-0 left-1/2 w-44 h-3.5 rounded-full bg-cyan-400/50 blur-[3px] ayla-disc-ignite" />
              <div className="pointer-events-none absolute bottom-1 left-1/2 w-52 h-[2px] rounded-full bg-gradient-to-r from-transparent via-cyan-300/95 to-transparent ayla-disc-ignite" />

              {/* Ondinhas neon na base da Ayla quando está falando */}
              {isSpeaking && (
                <div className="absolute bottom-3 px-4 py-1.5 rounded-full bg-slate-950/80 border border-emerald-400/40 backdrop-blur-md flex items-center gap-1.5 shadow-lg shadow-emerald-500/20">
                  {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((b) => (
                    <span
                      key={b}
                      className="w-1 rounded-full bg-emerald-400 animate-pulse"
                      style={{
                        height: `${b % 2 === 0 ? 16 : 8}px`,
                        animationDelay: `${b * 80}ms`,
                        animationDuration: "460ms",
                      }}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Badge de Status + Botão Gigante de Voz */}
            <div className="mt-2 flex flex-col items-center gap-3 text-center">
              <span
                className={`inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-xs font-extrabold uppercase tracking-wider border ${
                  listening
                    ? "bg-rose-500/20 text-rose-300 border-rose-500/40"
                    : isSpeaking
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                    : isPreparingAudio || loading
                    ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/40"
                    : "bg-slate-900 text-slate-300 border-slate-700"
                }`}
              >
                {isPreparingAudio || loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <span
                    className={`w-2 h-2 rounded-full ${
                      listening
                        ? "bg-rose-400 animate-ping"
                        : isSpeaking
                        ? "bg-emerald-400 animate-pulse"
                        : "bg-emerald-400"
                    }`}
                  />
                )}
                {statusLabel}
              </span>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={handleToggleMic}
                  disabled={loading}
                  className={`px-6 py-3 rounded-2xl text-sm font-black flex items-center gap-2 shadow-xl transition cursor-pointer ${
                    listening
                      ? "bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/30 animate-pulse"
                      : "bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-emerald-500/30"
                  }`}
                >
                  {listening ? (
                    <>
                      <MicOff className="w-4 h-4" /> Parar microfone
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" /> Falar com a Ayla
                    </>
                  )}
                </button>

                {(isSpeaking || isPreparingAudio) && (
                  <button
                    type="button"
                    onClick={stopAudio}
                    className="px-4 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-sm font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" /> Silenciar
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Coluna da Conversa / Legendas ao Vivo */}
          <div className="lg:col-span-7 flex flex-col h-[340px] sm:h-[460px] rounded-3xl bg-slate-900/75 border border-slate-800/90 shadow-2xl overflow-hidden ayla-panel-in">
            <div className="flex-1 p-4 sm:p-5 space-y-3.5 overflow-y-auto">
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`flex flex-col ${
                    m.sender === "user" ? "items-end" : "items-start"
                  }`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      m.sender === "user"
                        ? "bg-emerald-500 text-slate-950 font-semibold rounded-br-sm"
                        : "bg-slate-800/90 text-slate-100 border border-slate-700/80 rounded-bl-sm"
                    }`}
                  >
                    {m.sender === "ai" ? renderFormatted(m.text) : m.text}
                  </div>
                  {m.sender === "ai" && (
                    <button
                      type="button"
                      onClick={() => speakText(idx, m.text)}
                      className={`mt-1 inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-0.5 rounded-full transition cursor-pointer ${
                        speakingIdx === idx
                          ? "bg-emerald-500/20 text-emerald-300"
                          : loadingAudioIdx === idx
                          ? "bg-cyan-500/20 text-cyan-300"
                          : "text-slate-400 hover:text-emerald-300"
                      }`}
                    >
                      {speakingIdx === idx ? (
                        <>
                          <Square className="w-3 h-3 fill-current" /> Parar voz
                        </>
                      ) : loadingAudioIdx === idx ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" /> Preparando
                          voz...
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3.5 h-3.5" /> Ouvir resposta
                        </>
                      )}
                    </button>
                  )}
                </div>
              ))}

              {messages.length === 1 && (
                <div className="pt-1 space-y-2">
                  <p className="text-xs font-bold text-slate-400 flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-emerald-400" /> Clique
                    numa pergunta ou aperte o microfone para conversar:
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => sendMessage(q)}
                        disabled={loading}
                        className="text-left text-xs font-semibold px-3 py-2 rounded-xl bg-slate-950 hover:bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 transition cursor-pointer"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {loading && (
                <div className="inline-flex items-center gap-2 text-xs text-slate-300 bg-slate-800/80 px-3.5 py-2 rounded-2xl">
                  <Loader2 className="w-3.5 h-3.5 text-emerald-400 animate-spin" />
                  <span>Ayla pensando na resposta...</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Barra de entrada + CTA */}
            <div className="p-3.5 bg-slate-950/90 border-t border-slate-800 space-y-2.5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  stopListening();
                  sendMessage();
                }}
                className="flex items-center gap-2"
              >
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={
                    listening
                      ? "🎙️ Ouvindo você falar..."
                      : "Digite sua dúvida ou clique em 'Falar com a Ayla'..."
                  }
                  className="flex-1 px-4 py-3 rounded-xl bg-slate-900 border border-slate-700 focus:border-emerald-500 outline-none text-sm text-white"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="px-4 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black transition cursor-pointer flex items-center gap-1.5"
                >
                  <Send className="w-4 h-4" />
                  <span className="hidden sm:inline text-sm">Enviar</span>
                </button>
              </form>

              <button
                type="button"
                onClick={goToTrialForm}
                className="w-full py-2 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer"
              >
                <ArrowDownRight className="w-3.5 h-3.5" /> Quero meus 15 dias
                grátis agora
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // MODO CHAT COMPACTO NO CANTO (com botão 1-clique p/ expandir na Tela!)
  // =========================================================================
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
                <p className="font-black text-sm text-white leading-tight">
                  Ayla • CiberCosmos IA
                </p>
                <p className="text-[11px] font-semibold text-emerald-100 flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-200 inline-block animate-pulse" />{" "}
                  Online agora • Teste ao vivo
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setViewMode("stage")}
                className="p-1.5 rounded-xl bg-black/20 hover:bg-black/30 text-white transition cursor-pointer"
                title="Expandir Ayla na tela (Modo Holograma)"
                aria-label="Expandir Ayla na tela"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = !autoSpeak;
                  setAutoSpeak(next);
                  if (!next) stopAudio();
                }}
                className={`p-1.5 rounded-xl transition cursor-pointer ${
                  autoSpeak
                    ? "bg-black/20 text-white"
                    : "hover:bg-black/15 text-emerald-100/75"
                }`}
                title={
                  autoSpeak
                    ? "Voz automática ativada (clique p/ silenciar)"
                    : "Ativar voz automática da Ayla"
                }
                aria-label="Alternar voz automática"
              >
                {autoSpeak ? (
                  <Volume2 className="w-4 h-4" />
                ) : (
                  <VolumeX className="w-4 h-4" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowLiveStage((prev) => !prev)}
                className={`p-1.5 rounded-xl transition cursor-pointer ${
                  showLiveStage
                    ? "bg-black/20 text-white"
                    : "hover:bg-black/15 text-emerald-100/75"
                }`}
                title={
                  showLiveStage
                    ? "Recolher avatar ao vivo"
                    : "Mostrar avatar ao vivo da Ayla"
                }
                aria-label="Alternar avatar ao vivo"
              >
                {showLiveStage ? (
                  <Video className="w-4 h-4" />
                ) : (
                  <VideoOff className="w-4 h-4" />
                )}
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

          {/* Palco Ao Vivo compacto com sincronia exata */}
          {showLiveStage && (
            <div className="px-4 py-3 bg-gradient-to-b from-slate-900 to-slate-950 border-b border-slate-800/90 flex items-center gap-3.5">
              <div
                onClick={() =>
                  isSpeaking || isPreparingAudio
                    ? stopAudio()
                    : handleToggleMic()
                }
                title={
                  isSpeaking
                    ? "Clique para pausar a fala"
                    : "Clique para falar com a Ayla"
                }
                className={`relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden shrink-0 cursor-pointer transition-all duration-300 ${
                  listening
                    ? "ring-3 ring-rose-500 shadow-lg shadow-rose-500/30"
                    : isSpeaking
                    ? "ring-3 ring-emerald-400 shadow-lg shadow-emerald-500/35"
                    : isPreparingAudio || loading
                    ? "ring-2 ring-cyan-400 shadow-md shadow-cyan-500/25"
                    : "ring-2 ring-emerald-500/40 shadow-md"
                }`}
              >
                <video
                  src="/media/ayla-idle-loop.mp4?v=2"
                  poster="/media/ayla-avatar.jpg"
                  preload="auto"
                  autoPlay
                  loop
                  muted
                  playsInline
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${
                    isSpeaking ? "opacity-0" : "opacity-100"
                  }`}
                />
                <video
                  ref={talkingVideoRef}
                  src="/media/ayla-talking-loop.mp4"
                  preload="auto"
                  loop
                  muted
                  playsInline
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${
                    isSpeaking ? "opacity-100" : "opacity-0"
                  }`}
                />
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
                        : isPreparingAudio || loading
                        ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40"
                        : "bg-slate-800 text-slate-300 border border-slate-700"
                    }`}
                  >
                    {isPreparingAudio || loading ? (
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    ) : (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          listening
                            ? "bg-rose-400 animate-ping"
                            : isSpeaking
                            ? "bg-emerald-400 animate-pulse"
                            : "bg-emerald-400"
                        }`}
                      />
                    )}
                    {statusLabel}
                  </span>
                  <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                    {listening
                      ? "Pode falar sua dúvida normalmente!"
                      : isPreparingAudio
                      ? "Sincronizando a voz da Ayla..."
                      : isSpeaking
                      ? "Clique em Silenciar ou pergunte algo novo."
                      : "Aperte Falar ou expanda a Ayla na tela!"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    disabled={loading}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer ${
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
                        <Mic className="w-3.5 h-3.5" /> Falar
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("stage")}
                    className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/30 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <Maximize2 className="w-3 h-3" /> Tela cheia
                  </button>
                  {(isSpeaking || isPreparingAudio) && (
                    <button
                      type="button"
                      onClick={stopAudio}
                      className="px-2 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Square className="w-3 h-3 fill-current" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Mensagens */}
          <div
            className={`p-3.5 sm:p-4 space-y-3 ${
              showLiveStage ? "h-[min(32vh,225px)]" : "h-[min(45vh,340px)]"
            } overflow-y-auto bg-slate-950/90`}
          >
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${
                  m.sender === "user" ? "items-end" : "items-start"
                }`}
              >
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
                        : loadingAudioIdx === idx
                        ? "bg-cyan-500/20 text-cyan-300"
                        : "text-slate-400 hover:text-emerald-300"
                    }`}
                  >
                    {speakingIdx === idx ? (
                      <>
                        <Square className="w-3 h-3 fill-current" /> Parar voz
                      </>
                    ) : loadingAudioIdx === idx ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" /> Preparando
                        voz...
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
                  <Sparkles className="w-3 h-3 text-emerald-400" /> Perguntas
                  rápidas (clique pra testar):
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
              <ArrowDownRight className="w-3.5 h-3.5" /> Quero meus 15 dias
              grátis agora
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
                {listening ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
              </button>
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  listening
                    ? "🎙️ Pode falar agora..."
                    : "Pergunte ou clique no microfone..."
                }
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
        onClick={() => {
          if (isOpen) {
            setIsOpen(false);
          } else {
            setViewMode("stage");
            setIsOpen(true);
          }
        }}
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
        <span>{isOpen ? "Fechar Ayla" : "Fale com a Ayla (IA)"}</span>
      </button>
    </div>
  );
}
