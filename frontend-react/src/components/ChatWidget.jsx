import { useState, useEffect, useRef } from "react";
import {
  Bot,
  Send,
  X,
  Headphones,
  Volume2,
  VolumeX,
  Square,
  Loader2,
  Mic,
  MicOff,
  MessageCircle,
  MessageSquare,
  Video,
  VideoOff,
  Sparkles,
} from "lucide-react";
import { API_BASE_URL, sendChatMessage } from "../services/api";
import { playHologramChime } from "../utils/hologramFx";
import { useDialog } from "./ui/DialogProvider";

export default function ChatWidget({
  slug,
  companyName,
  phone = "",
  isClinic = false,
  aiAvatarName = "",
  aiAvatarUrl = "",
  aiAvatarVideoUrl = "",
  themeBg,
  themeBgStyle = {},
  cartSummary = "",
}) {
  const dialog = useDialog();
  const vipVideoTrim = (aiAvatarVideoUrl || "").trim();
  const hasVipVideo = Boolean(vipVideoTrim);
  const isFullbodyHologram = vipVideoTrim.endsWith("-talking.webm");
  const vipIdleUrl = isFullbodyHologram
    ? vipVideoTrim.replace("-talking.webm", "-idle.webm")
    : "";
  const vipWelcomeUrl = isFullbodyHologram
    ? vipVideoTrim.replace("-talking.webm", "-welcome.webm")
    : "";

  const [isOpen, setIsOpen] = useState(false);
  const [isClosingHologram, setIsClosingHologram] = useState(false);
  const [showChatBox, setShowChatBox] = useState(!isFullbodyHologram);
  const [playingWelcome, setPlayingWelcome] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState([]);
  const [speakingIdx, setSpeakingIdx] = useState(null);
  const [loadingAudioIdx, setLoadingAudioIdx] = useState(null);
  const [listening, setListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(hasVipVideo);
  const [showVipStage, setShowVipStage] = useState(true);

  const bottomRef = useRef(null);
  const audioRef = useRef(null);
  const audioReqIdRef = useRef(0);
  const audioCacheRef = useRef({});
  const recognitionRef = useRef(null);
  const avatarVideoRef = useRef(null);
  const welcomeVideoRef = useRef(null);
  const welcomePlayedRef = useRef(false);

  const isSpeaking = speakingIdx !== null;
  const isPreparingAudio = loadingAudioIdx !== null && !isSpeaking;

  function stopWelcomeVideo() {
    if (welcomeVideoRef.current) {
      welcomeVideoRef.current.pause();
      try {
        welcomeVideoRef.current.currentTime = 0;
      } catch {
        // ignore
      }
    }
    setPlayingWelcome(false);
  }

  function openWidget() {
    setIsClosingHologram(false);
    if (isFullbodyHologram) {
      setShowChatBox(false);
      setIsOpen(true);
      if (autoSpeak) playHologramChime("in");
      // Na 1ª abertura, roda o vídeo de boas-vindas com áudio + lip-sync 100% REAL logo após iniciar o feixe!
      if (vipWelcomeUrl && !welcomePlayedRef.current) {
        welcomePlayedRef.current = true;
        setPlayingWelcome(true);
        setTimeout(() => {
          const wv = welcomeVideoRef.current;
          if (wv) {
            wv.currentTime = 0;
            wv.muted = false;
            wv.play().catch(() => {
              setPlayingWelcome(false);
            });
          }
        }, 550);
      }
    } else {
      setShowChatBox(true);
      setIsOpen(true);
    }
  }

  function closeWidgetSmoothly() {
    stopSpeaking();
    stopWelcomeVideo();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setListening(false);
    }
    if (isFullbodyHologram && !showChatBox) {
      if (isClosingHologram) return;
      if (autoSpeak) playHologramChime("out");
      setIsClosingHologram(true);
      setTimeout(() => {
        setIsOpen(false);
        setIsClosingHologram(false);
      }, 480);
    } else {
      setIsOpen(false);
    }
  }

  // Ativa auto-voz e modo holograma por padrão quando a empresa tem Avatar VIP em vídeo
  useEffect(() => {
    setAutoSpeak(hasVipVideo);
    setShowChatBox(!isFullbodyHologram);
    welcomePlayedRef.current = false;
  }, [slug, vipVideoTrim, hasVipVideo, isFullbodyHologram]);

  // Sincronia exata: vídeo falando SÓ roda quando o áudio realmente começou a tocar!
  useEffect(() => {
    const vid = avatarVideoRef.current;
    if (!vid) return;
    if (isSpeaking && !playingWelcome) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [isSpeaking, playingWelcome, isOpen, showVipStage, showChatBox, aiAvatarVideoUrl]);

  function stopSpeaking() {
    stopWelcomeVideo();
    audioReqIdRef.current += 1;
    if (audioRef.current) {
      audioRef.current.onplaying = null;
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingIdx(null);
    setLoadingAudioIdx(null);
  }

  async function handleSpeak(idx, text) {
    if (speakingIdx === idx || loadingAudioIdx === idx) {
      stopSpeaking();
      return;
    }
    stopSpeaking();
    const reqId = audioReqIdRef.current;
    setLoadingAudioIdx(idx);

    try {
      let url = audioCacheRef.current[text];
      if (!url) {
        const res = await fetch(`${API_BASE_URL}/tts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        if (reqId !== audioReqIdRef.current) return;
        if (!res.ok) throw new Error("TTS indisponível");
        const blob = await res.blob();
        if (reqId !== audioReqIdRef.current) return;
        url = URL.createObjectURL(blob);
        audioCacheRef.current[text] = url;
      }
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onplaying = () => {
        if (reqId !== audioReqIdRef.current) return;
        setLoadingAudioIdx(null);
        setSpeakingIdx(idx);
      };
      audio.onended = () => {
        if (reqId !== audioReqIdRef.current) return;
        setSpeakingIdx(null);
        setLoadingAudioIdx(null);
      };
      audio.onerror = () => {
        if (reqId !== audioReqIdRef.current) return;
        setSpeakingIdx(null);
        setLoadingAudioIdx(null);
      };
      await audio.play();
    } catch {
      if (reqId !== audioReqIdRef.current) return;
      setLoadingAudioIdx(null);
      if ("speechSynthesis" in window) {
        const clean = String(text)
          .replace(/[*_`#>]+/g, "")
          .replace(/https?:\/\/\S+/g, "");
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = "pt-BR";
        utter.onstart = () => {
          if (reqId !== audioReqIdRef.current) return;
          setSpeakingIdx(idx);
        };
        utter.onend = () => {
          if (reqId !== audioReqIdRef.current) return;
          setSpeakingIdx(null);
        };
        utter.onerror = () => {
          if (reqId !== audioReqIdRef.current) return;
          setSpeakingIdx(null);
        };
        window.speechSynthesis.speak(utter);
      }
    }
  }

  // Sempre que trocar de empresa, reinicia a mensagem de boas-vindas
  useEffect(() => {
    stopSpeaking();
    const intro = aiAvatarName
      ? `Olá! Eu sou ${aiAvatarName}, atendente virtual da ${companyName}. Como posso te ajudar hoje?`
      : `Olá! Sou o atendente virtual da ${companyName}. Como posso te ajudar hoje?`;
    setMessages([{ sender: "bot", text: intro }]);
  }, [slug, companyName, aiAvatarName]);

  useEffect(() => {
    if (!isOpen) {
      stopSpeaking();
      stopListening();
    }
  }, [isOpen]);

  // Rola o chat automaticamente para a última mensagem
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen]);

  function stopListening() {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignora erro se já estiver parado
      }
      recognitionRef.current = null;
    }
    setListening(false);
  }

  async function submitText(rawText) {
    const text = (rawText ?? input).trim();
    if (!text || !slug || isLoading) return;

    stopSpeaking();
    const recentHistory = messages.slice(-8);
    setMessages((prev) => [...prev, { sender: "user", text }]);
    setInput("");
    setIsLoading(true);

    try {
      const data = await sendChatMessage(slug, text, recentHistory, cartSummary);
      const replyText = data.reply || "";
      let newIdx = 0;
      setMessages((prev) => {
        newIdx = prev.length;
        return [...prev, { sender: "bot", text: replyText }];
      });
      if (hasVipVideo && autoSpeak && replyText) {
        setTimeout(() => handleSpeak(newIdx, replyText), 40);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          sender: "bot",
          text:
            err.message || "Desculpe, não consegui conectar ao atendente agora.",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSend(e) {
    e.preventDefault();
    stopListening();
    await submitText();
  }

  function handleToggleMic() {
    if (listening) {
      stopListening();
      return;
    }
    stopSpeaking();
    const SpeechRec =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      dialog.toast({
        title: "Microfone indisponível",
        message: "Seu navegador não suporta ditado por microfone. Use Chrome, Edge ou Safari, ou digite sua pergunta.",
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
          submitText(finalTranscript.trim());
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      setListening(false);
    }
  }

  const cleanDigits = String(phone || "").replace(/\D/g, "");
  const waNumber = cleanDigits
    ? cleanDigits.startsWith("55")
      ? cleanDigits
      : `55${cleanDigits}`
    : "";
  const lastUserQuestion =
    [...messages].reverse().find((m) => m.sender === "user")?.text || "";
  const waText = lastUserQuestion
    ? `Olá! Estava no site da ${companyName} e gostaria de continuar pelo WhatsApp: ${lastUserQuestion}`
    : isClinic
    ? `Olá! Estava no site da ${companyName} e gostaria de agendar um horário.`
    : `Olá! Estava no site da ${companyName} e gostaria de fazer um pedido.`;
  const waHref = waNumber
    ? `https://wa.me/${waNumber}?text=${encodeURIComponent(waText)}`
    : "";

  const displayName = aiAvatarName || `Atendente ${companyName}`;
  const lastAiMessage = [...messages].reverse().find((m) => m.sender === "ai");

  return (
    <div className="fixed bottom-4 right-3 sm:bottom-6 sm:right-6 z-50 flex flex-col items-end pointer-events-none">
      {/* MODO HOLOGRAMA VIP DE CORPO INTEIRO (ex: Luna na Espetos & cia — ZERO caixa de chat, feixe laser + boas-vindas sincronizadas!) */}
      {isOpen && isFullbodyHologram && !showChatBox && (
        <div className="flex flex-col items-end pointer-events-none">
          {/* Balão translúcido elegante com a última resposta (ou status de voz) */}
          {(listening || isLoading || isPreparingAudio || playingWelcome || (messages.length > 1 && lastAiMessage)) && (
            <div className="pointer-events-auto mb-1.5 max-w-[290px] sm:max-w-[330px] flex flex-col items-end gap-1.5">
              {listening && (
                <div className="px-3.5 py-2 rounded-2xl bg-rose-950/90 backdrop-blur-md border border-rose-500/60 text-rose-100 text-xs font-bold shadow-xl">
                  🎙️ {input ? `"${input}"` : `Pode falar com ${displayName}...`}
                </div>
              )}
              {!listening && (isLoading || isPreparingAudio) && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/90 backdrop-blur-md border border-amber-400/50 text-amber-200 text-[11px] font-extrabold shadow-xl">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {isLoading ? `${displayName} verificando...` : "Preparando voz..."}
                </div>
              )}
              {!listening && !isLoading && playingWelcome && (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-slate-950/88 backdrop-blur-md border border-amber-400/55 text-amber-200 text-[11px] font-extrabold shadow-xl">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                  {displayName} dando boas-vindas...
                  <button
                    type="button"
                    onClick={stopWelcomeVideo}
                    className="ml-1 px-2 py-0.5 rounded-full bg-amber-500/20 hover:bg-amber-500/35 text-amber-100 text-[10px] cursor-pointer"
                  >
                    Pular
                  </button>
                </div>
              )}
              {!listening && !isLoading && !playingWelcome && messages.length > 1 && lastAiMessage && (
                <div className="rounded-2xl bg-slate-950/90 backdrop-blur-md border border-amber-400/40 px-3.5 py-2.5 text-xs text-slate-100 shadow-2xl max-h-36 overflow-y-auto whitespace-pre-wrap leading-relaxed">
                  {lastAiMessage.text}
                </div>
              )}
            </div>
          )}

          {/* HOLOGRAMA CORPO INTEIRO TRANSPARENTE + FEIXE LASER ÂMBAR/DOURADO */}
          <div
            onClick={() =>
              playingWelcome || isSpeaking || isPreparingAudio
                ? stopSpeaking()
                : handleToggleMic()
            }
            title={
              playingWelcome || isSpeaking
                ? `Clique para silenciar ${displayName}`
                : `Clique em ${displayName} para falar por voz`
            }
            className="pointer-events-auto relative w-44 h-[370px] sm:w-52 sm:h-[450px] md:w-56 md:h-[490px] cursor-pointer select-none group"
          >
            {/* Aura luminosa atrás da silhueta */}
            <div
              className={`pointer-events-none absolute inset-x-6 inset-y-10 rounded-full blur-3xl transition-all duration-500 ${
                listening
                  ? "bg-rose-500/35 scale-105"
                  : playingWelcome || isSpeaking
                  ? "bg-amber-400/35 scale-105"
                  : "bg-amber-500/15 group-hover:bg-amber-400/25"
              }`}
            />

            <div
              className={`absolute inset-0 ${
                isClosingHologram ? "ayla-beam-out" : "ayla-beam-in"
              }`}
            >
              {/* Idle parada sorrindo */}
              <video
                preload="auto"
                autoPlay
                loop
                muted
                playsInline
                className={`absolute inset-0 w-full h-full object-contain drop-shadow-[0_14px_26px_rgba(2,6,23,0.5)] transition-opacity duration-200 ${
                  playingWelcome || isSpeaking ? "opacity-0" : "opacity-100"
                }`}
              >
                <source src={vipIdleUrl} type="video/webm" />
              </video>

              {/* Talking loop sincronizado com voz TTS para respostas dinâmicas */}
              <video
                ref={avatarVideoRef}
                preload="auto"
                loop
                muted
                playsInline
                className={`absolute inset-0 w-full h-full object-contain drop-shadow-[0_16px_30px_rgba(245,158,11,0.45)] transition-opacity duration-200 ${
                  !playingWelcome && isSpeaking ? "opacity-100" : "opacity-0"
                }`}
              >
                <source src={vipVideoTrim} type="video/webm" />
              </video>

              {/* Vídeo de Boas-Vindas 100% Lip-Sync REAL com áudio original */}
              {vipWelcomeUrl && (
                <video
                  ref={welcomeVideoRef}
                  preload="auto"
                  playsInline
                  onEnded={() => setPlayingWelcome(false)}
                  onError={() => setPlayingWelcome(false)}
                  className={`absolute inset-0 w-full h-full object-contain drop-shadow-[0_16px_30px_rgba(245,158,11,0.48)] transition-opacity duration-200 ${
                    playingWelcome ? "opacity-100" : "opacity-0 pointer-events-none"
                  }`}
                >
                  <source src={vipWelcomeUrl} type="video/webm" />
                </video>
              )}
            </div>

            {/* Cone de luz holográfica dourada envolvendo o corpo na materialização */}
            {!isClosingHologram && (
              <div className="pointer-events-none absolute bottom-1 left-1/2 w-44 h-[95%] bg-gradient-to-t from-amber-400/35 via-yellow-300/12 to-transparent blur-md ayla-cone-glow" />
            )}

            {/* Feixe laser dourado/âmbar varrendo dos pés à cabeça (e reverso ao fechar) */}
            <div
              className={`pointer-events-none absolute left-1/2 w-44 h-1.5 rounded-full bg-gradient-to-r from-transparent via-amber-200 to-transparent shadow-[0_0_24px_rgba(251,191,36,1)] ${
                isClosingHologram ? "ayla-scanline-out" : "ayla-scanline"
              }`}
            />

            {/* Partículas douradas subindo da base */}
            <div className="pointer-events-none absolute inset-x-3 bottom-2 h-44 overflow-hidden">
              {[
                { left: "22%", delay: "0.1s" },
                { left: "48%", delay: "1.1s" },
                { left: "74%", delay: "0.6s" },
              ].map((pt, i) => (
                <span
                  key={i}
                  style={{ left: pt.left, animationDelay: pt.delay }}
                  className="ayla-particle absolute bottom-0 w-1 h-1 rounded-full bg-amber-300/85 shadow-[0_0_8px_rgba(251,191,36,0.95)]"
                />
              ))}
            </div>

            {/* Disco holográfico de projeção sob as botas */}
            <div
              className={`pointer-events-none absolute bottom-0 left-1/2 h-3 rounded-full blur-[2px] transition-all duration-300 ayla-disc-ignite ${
                listening
                  ? "w-36 bg-rose-500/55 shadow-[0_0_22px_rgba(244,63,94,0.85)]"
                  : playingWelcome || isSpeaking
                  ? "w-36 bg-amber-400/60 shadow-[0_0_22px_rgba(251,191,36,0.9)]"
                  : "w-28 bg-amber-400/40"
              }`}
            />
            <div
              className={`pointer-events-none absolute bottom-1 left-1/2 h-[2px] rounded-full bg-gradient-to-r from-transparent to-transparent transition-all duration-300 ayla-disc-ignite ${
                listening
                  ? "w-40 via-rose-400"
                  : playingWelcome || isSpeaking
                  ? "w-40 via-amber-200"
                  : "w-32 via-amber-300/85"
              }`}
            />
          </div>

          {/* Barra minimalista flutuante nos pés do holograma (Falar + Digitar + Chat + Fechar) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              stopWelcomeVideo();
              submitText(input);
            }}
            className="pointer-events-auto -mt-1 flex items-center gap-1.5 bg-slate-950/88 backdrop-blur-md border border-amber-400/50 p-1.5 rounded-full shadow-2xl w-[min(92vw,340px)]"
          >
            <button
              type="button"
              onClick={() => {
                stopWelcomeVideo();
                handleToggleMic();
              }}
              disabled={isLoading}
              className={`p-2 rounded-full transition cursor-pointer shrink-0 shadow ${
                listening
                  ? "bg-rose-600 hover:bg-rose-500 text-white animate-pulse"
                  : "bg-gradient-to-r from-amber-400 to-yellow-400 hover:from-amber-300 hover:to-yellow-300 text-slate-950"
              }`}
              title={listening ? "Parar microfone" : `Falar por voz com ${displayName}`}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={isLoading}
              placeholder={
                listening ? "🎙️ Ouvindo..." : `Pergunte para ${displayName}...`
              }
              className="flex-1 min-w-0 bg-transparent px-1.5 py-1 text-xs text-white placeholder:text-slate-400 outline-none"
            />

            {input.trim() ? (
              <button
                type="submit"
                disabled={isLoading}
                className="p-2 rounded-full bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 transition cursor-pointer shrink-0"
                title={`Enviar para ${displayName}`}
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            ) : (playingWelcome || isSpeaking || isPreparingAudio) ? (
              <button
                type="button"
                onClick={stopSpeaking}
                className="p-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer shrink-0"
                title={`Silenciar ${displayName}`}
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => {
                stopWelcomeVideo();
                setShowChatBox(true);
              }}
              className="p-2 rounded-full bg-slate-800/90 hover:bg-slate-700 text-amber-300 transition cursor-pointer shrink-0"
              title="Abrir histórico do chat"
            >
              <MessageSquare className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={closeWidgetSmoothly}
              className="p-2 rounded-full bg-slate-800/90 hover:bg-rose-600 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
              title={`Fechar ${displayName}`}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* Botão flutuante (oculto quando o holograma de corpo inteiro já está aberto na tela) */}
      {(!isOpen || showChatBox || !isFullbodyHologram) && (
        <button
          onClick={() => (isOpen ? closeWidgetSmoothly() : openWidget())}
          style={themeBgStyle}
          title={
            aiAvatarName
              ? `Falar com ${aiAvatarName}`
              : `Atendente virtual ${companyName}`
          }
          className={`pointer-events-auto relative w-14 h-14 sm:w-16 sm:h-16 ${themeBg} text-white rounded-full flex items-center justify-center shadow-2xl hover:scale-105 transition cursor-pointer ${
            aiAvatarUrl ? "p-0.5 ring-2 ring-white/80" : ""
          }`}
        >
          {aiAvatarUrl ? (
            <img
              src={aiAvatarUrl}
              alt={aiAvatarName || companyName}
              className="w-full h-full rounded-full object-cover"
            />
          ) : (
            <Bot className="w-6 h-6 sm:w-7 sm:h-7" />
          )}
          <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-white shadow" />
        </button>
      )}

      {/* Janela do Chat */}
      {isOpen && (!isFullbodyHologram || showChatBox) && (
        <div
          className={`pointer-events-auto fixed bottom-20 left-3 right-3 sm:left-auto sm:bottom-24 sm:right-6 sm:w-96 ${
            hasVipVideo && showVipStage
              ? "h-[min(80vh,580px)]"
              : "h-[min(72vh,500px)]"
          } bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden`}
        >
          <div
            style={themeBgStyle}
            className={`${themeBg} text-white p-4 flex items-center justify-between`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {aiAvatarUrl ? (
                <img
                  src={aiAvatarUrl}
                  alt={aiAvatarName || companyName}
                  className="w-10 h-10 rounded-full object-cover border-2 border-white/60 shadow shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                  <Headphones className="w-4 h-4" />
                </div>
              )}
              <div className="min-w-0">
                <h4 className="font-bold text-sm truncate">
                  {aiAvatarName
                    ? `${aiAvatarName} • ${companyName}`
                    : `Atendente: ${companyName}`}
                </h4>
                <span className="text-xs text-white/80 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 inline-block animate-ping" />
                  {hasVipVideo ? "Avatar VIP ao vivo" : "Online com IA"}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1">
              {isFullbodyHologram && (
                <button
                  type="button"
                  onClick={() => setShowChatBox(false)}
                  className="px-2 py-1 rounded-lg bg-black/25 hover:bg-black/35 text-white text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition"
                  title={`Voltar para ${displayName} em Holograma na tela`}
                >
                  <Sparkles className="w-3 h-3" /> Holograma
                </button>
              )}
              {hasVipVideo && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !autoSpeak;
                      setAutoSpeak(next);
                      if (!next) stopSpeaking();
                    }}
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      autoSpeak
                        ? "bg-black/20 text-white"
                        : "hover:bg-black/15 text-white/75"
                    }`}
                    title={
                      autoSpeak
                        ? "Voz automática ligada (clique p/ mutar)"
                        : "Ativar voz automática"
                    }
                  >
                    {autoSpeak ? (
                      <Volume2 className="w-4 h-4" />
                    ) : (
                      <VolumeX className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowVipStage((p) => !p)}
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      showVipStage
                        ? "bg-black/20 text-white"
                        : "hover:bg-black/15 text-white/75"
                    }`}
                    title={
                      showVipStage
                        ? "Recolher palco do avatar"
                        : "Mostrar avatar ao vivo"
                    }
                  >
                    {showVipStage ? (
                      <Video className="w-4 h-4" />
                    ) : (
                      <VideoOff className="w-4 h-4" />
                    )}
                  </button>
                </>
              )}
              <button
                onClick={closeWidgetSmoothly}
                className="text-white/80 hover:text-white p-1 cursor-pointer"
                aria-label="Fechar chat"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Palco Ao Vivo do Avatar VIP (liberado exclusivamente pelo Super Admin!) */}
          {hasVipVideo && showVipStage && (
            <div className="px-4 py-3 bg-gradient-to-b from-slate-900 to-slate-950 border-b border-slate-800 flex items-center gap-3.5 text-white shrink-0">
              <div
                onClick={() =>
                  isSpeaking || isPreparingAudio
                    ? stopSpeaking()
                    : handleToggleMic()
                }
                title={
                  isSpeaking
                    ? "Clique para silenciar"
                    : `Clique para falar com ${displayName}`
                }
                className={`relative w-24 h-24 rounded-2xl overflow-hidden bg-slate-950 shrink-0 cursor-pointer transition-all duration-300 ${
                  listening
                    ? "ring-3 ring-rose-500 shadow-lg shadow-rose-500/30"
                    : isSpeaking
                    ? "ring-3 ring-emerald-400 shadow-lg shadow-emerald-500/35"
                    : isPreparingAudio || isLoading
                    ? "ring-2 ring-cyan-400"
                    : "ring-2 ring-white/25"
                }`}
              >
                {/* Estado calmo/parado: foto serena do avatar */}
                {aiAvatarUrl ? (
                  <img
                    src={aiAvatarUrl}
                    alt={displayName}
                    className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${
                      isSpeaking ? "opacity-0" : "opacity-100"
                    }`}
                  />
                ) : (
                  <div
                    className={`absolute inset-0 flex items-center justify-center bg-slate-900 transition-opacity duration-200 ${
                      isSpeaking ? "opacity-0" : "opacity-100"
                    }`}
                  >
                    <Bot className="w-10 h-10 text-emerald-400" />
                  </div>
                )}

                {/* Vídeo VIP falando — SÓ aparece quando o áudio realmente sai! */}
                <video
                  ref={avatarVideoRef}
                  src={aiAvatarVideoUrl}
                  poster={aiAvatarUrl || undefined}
                  preload="auto"
                  loop
                  muted
                  playsInline
                  className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-200 ${
                    isSpeaking ? "opacity-100" : "opacity-0"
                  }`}
                />

                {isSpeaking && (
                  <div className="absolute bottom-1.5 inset-x-2 py-1 px-2 rounded-full bg-slate-950/75 flex items-center justify-center gap-1">
                    {[0, 1, 2, 3, 4, 5].map((b) => (
                      <span
                        key={b}
                        className="w-1 rounded-full bg-emerald-400 animate-pulse"
                        style={{
                          height: `${b % 2 === 0 ? 11 : 6}px`,
                          animationDelay: `${b * 90}ms`,
                          animationDuration: "500ms",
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
                        : isPreparingAudio || isLoading
                        ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40"
                        : "bg-slate-800 text-slate-300 border border-slate-700"
                    }`}
                  >
                    {isPreparingAudio || isLoading ? (
                      <Loader2 className="w-2.5 h-2.5 animate-spin" />
                    ) : (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          listening
                            ? "bg-rose-400 animate-ping"
                            : "bg-emerald-400 animate-pulse"
                        }`}
                      />
                    )}
                    {listening
                      ? "Ouvindo você..."
                      : isSpeaking
                      ? "Falando ao vivo"
                      : isPreparingAudio
                      ? "Preparando voz..."
                      : isLoading
                      ? "Pensando..."
                      : "Pronta pra atender"}
                  </span>
                  <p className="text-[11px] text-slate-400 mt-1 leading-snug">
                    {listening
                      ? "Pode falar sua dúvida normalmente!"
                      : isSpeaking
                      ? "Respondendo por voz ao vivo."
                      : `Aperte Falar e converse com ${displayName}!`}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    disabled={isLoading}
                    className={`px-3 py-1.5 rounded-xl text-[11px] font-extrabold flex items-center gap-1 transition cursor-pointer ${
                      listening
                        ? "bg-rose-600 hover:bg-rose-500 text-white"
                        : "bg-emerald-500 hover:bg-emerald-400 text-slate-950"
                    }`}
                  >
                    {listening ? (
                      <>
                        <MicOff className="w-3.5 h-3.5" /> Parar
                      </>
                    ) : (
                      <>
                        <Mic className="w-3.5 h-3.5" /> Falar por voz
                      </>
                    )}
                  </button>
                  {(isSpeaking || isPreparingAudio) && (
                    <button
                      type="button"
                      onClick={stopSpeaking}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Square className="w-3 h-3 fill-current" /> Silenciar
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-slate-50 text-sm">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                style={msg.sender === "user" ? themeBgStyle : undefined}
                className={
                  msg.sender === "user"
                    ? `${themeBg} text-white p-3 rounded-xl rounded-tr-none ml-auto max-w-[85%] shadow-sm`
                    : "bg-white border border-slate-200 p-3 rounded-xl rounded-tl-none text-slate-700 max-w-[85%] shadow-sm whitespace-pre-line"
                }
              >
                <div>
                  {String(msg.text || "")
                    .split(/(https?:\/\/[^\s]+)/g)
                    .map((part, pIdx) =>
                      /^https?:\/\//i.test(part) ? (
                        <a
                          key={pIdx}
                          href={part.replace(/[),.;!?]+$/, "")}
                          target="_blank"
                          rel="noreferrer"
                          className={`underline font-semibold break-all ${
                            msg.sender === "user"
                              ? "text-white"
                              : "text-blue-600 hover:text-blue-800"
                          }`}
                        >
                          {part}
                        </a>
                      ) : (
                        <span key={pIdx}>{part}</span>
                      )
                    )}
                </div>
                {msg.sender === "bot" && (
                  <div className="mt-2 pt-1.5 border-t border-slate-100 flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleSpeak(idx, msg.text)}
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold transition cursor-pointer ${
                        speakingIdx === idx
                          ? "bg-rose-50 text-rose-600 border border-rose-200"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-600"
                      }`}
                      title="Ouvir esta resposta em áudio"
                    >
                      {loadingAudioIdx === idx ? (
                        <>
                          <Loader2 className="w-3 h-3 animate-spin" /> Gerando
                          áudio...
                        </>
                      ) : speakingIdx === idx ? (
                        <>
                          <Square className="w-3 h-3" /> Parar
                        </>
                      ) : (
                        <>
                          <Volume2 className="w-3 h-3" /> Ouvir
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            ))}
            {isLoading && (
              <div className="bg-white border border-slate-200 p-3 rounded-xl rounded-tl-none text-slate-500 max-w-[85%] shadow-sm italic">
                Pensando...
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {waHref && (
            <div className="px-3 py-2 bg-emerald-50 border-t border-emerald-200/80 flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-emerald-900 truncate">
                {isClinic
                  ? "Prefere agendar no Zap?"
                  : "Prefere continuar no Zap?"}
              </span>
              <a
                href={waHref}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold shadow-xs transition"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                {isClinic ? "Agendar no WhatsApp" : "Ir pro WhatsApp"}
              </a>
            </div>
          )}

          <form
            onSubmit={handleSend}
            className="p-3 bg-white border-t border-slate-200 flex gap-2"
          >
            <button
              type="button"
              onClick={handleToggleMic}
              disabled={isLoading}
              className={`px-3 py-2 rounded-lg text-sm font-semibold transition cursor-pointer flex items-center justify-center ${
                listening
                  ? "bg-rose-600 text-white animate-pulse"
                  : "bg-slate-100 hover:bg-slate-200 text-slate-700"
              }`}
              title={listening ? "Parar microfone" : "Falar pergunta por voz"}
              aria-label="Falar pelo microfone"
            >
              {listening ? (
                <MicOff className="w-4 h-4" />
              ) : (
                <Mic className="w-4 h-4" />
              )}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                listening
                  ? "🎙️ Pode falar agora..."
                  : "Pergunte ou clique no microfone..."
              }
              required
              className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-slate-400 outline-none"
            />
            <button
              type="submit"
              disabled={isLoading}
              style={themeBgStyle}
              className={`${themeBg} text-white px-4 py-2 rounded-lg text-sm font-semibold hover:opacity-90 transition disabled:opacity-50 cursor-pointer`}
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
