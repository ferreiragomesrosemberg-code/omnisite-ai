import { useState, useEffect, useRef } from "react";
import { Bot, Send, X, Headphones, Volume2, Square, Loader2, Mic, MicOff, MessageCircle } from "lucide-react";
import { API_BASE_URL, sendChatMessage } from "../services/api";

export default function ChatWidget({
  slug,
  companyName,
  phone = "",
  isClinic = false,
  aiAvatarName = "",
  aiAvatarUrl = "",
  themeBg,
  themeBgStyle = {},
  cartSummary = "",
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState([]);
  const [speakingIdx, setSpeakingIdx] = useState(null);
  const [loadingAudioIdx, setLoadingAudioIdx] = useState(null);
  const [listening, setListening] = useState(false);
  const bottomRef = useRef(null);
  const audioRef = useRef(null);
  const audioCacheRef = useRef({});
  const recognitionRef = useRef(null);

  function stopSpeaking() {
    if (audioRef.current) {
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
    setLoadingAudioIdx(idx);

    try {
      let url = audioCacheRef.current[text];
      if (!url) {
        const res = await fetch(`${API_BASE_URL}/tts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text }),
        });
        if (!res.ok) throw new Error("TTS indisponível");
        const blob = await res.blob();
        url = URL.createObjectURL(blob);
        audioCacheRef.current[text] = url;
      }
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => setSpeakingIdx(null);
      audio.onerror = () => setSpeakingIdx(null);
      setLoadingAudioIdx(null);
      setSpeakingIdx(idx);
      await audio.play();
    } catch {
      setLoadingAudioIdx(null);
      // Fallback nativo do navegador em PT-BR
      if ("speechSynthesis" in window) {
        const clean = String(text).replace(/[*_`#>]+/g, "").replace(/https?:\/\/\S+/g, "");
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = "pt-BR";
        utter.onend = () => setSpeakingIdx(null);
        utter.onerror = () => setSpeakingIdx(null);
        setSpeakingIdx(idx);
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

    const recentHistory = messages.slice(-8);
    setMessages((prev) => [...prev, { sender: "user", text }]);
    setInput("");
    setIsLoading(true);

    try {
      const data = await sendChatMessage(slug, text, recentHistory, cartSummary);
      setMessages((prev) => [...prev, { sender: "bot", text: data.reply }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { sender: "bot", text: err.message || "Desculpe, não consegui conectar ao atendente agora." },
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
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      alert("Seu navegador não suporta ditado por microfone. Use Chrome, Edge ou Safari, ou digite sua pergunta.");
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
  const waNumber = cleanDigits ? (cleanDigits.startsWith("55") ? cleanDigits : `55${cleanDigits}`) : "";
  const lastUserQuestion = [...messages].reverse().find((m) => m.sender === "user")?.text || "";
  const waText = lastUserQuestion
    ? `Olá! Estava no site da ${companyName} e gostaria de continuar pelo WhatsApp: ${lastUserQuestion}`
    : isClinic
    ? `Olá! Estava no site da ${companyName} e gostaria de agendar um horário.`
    : `Olá! Estava no site da ${companyName} e gostaria de fazer um pedido.`;
  const waHref = waNumber ? `https://wa.me/${waNumber}?text=${encodeURIComponent(waText)}` : "";

  return (
    <div className="fixed bottom-4 right-3 sm:bottom-6 sm:right-6 z-50">
      {/* Botão flutuante */}
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        style={themeBgStyle}
        title={aiAvatarName ? `Falar com ${aiAvatarName}` : `Atendente virtual ${companyName}`}
        className={`relative w-14 h-14 sm:w-16 sm:h-16 ${themeBg} text-white rounded-full flex items-center justify-center shadow-2xl hover:scale-105 transition cursor-pointer ${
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

      {/* Janela do Chat */}
      {isOpen && (
        <div className="fixed bottom-20 left-3 right-3 sm:left-auto sm:bottom-24 sm:right-6 sm:w-96 h-[min(72vh,500px)] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          <div style={themeBgStyle} className={`${themeBg} text-white p-4 flex items-center justify-between`}>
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
                  {aiAvatarName ? `${aiAvatarName} • ${companyName}` : `Atendente: ${companyName}`}
                </h4>
                <span className="text-xs text-white/80 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 inline-block animate-ping" />
                  Online com IA
                </span>
              </div>
            </div>
            <button onClick={() => setIsOpen(false)} className="text-white/80 hover:text-white">
              <X className="w-5 h-5" />
            </button>
          </div>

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
                            msg.sender === "user" ? "text-white" : "text-blue-600 hover:text-blue-800"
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
                          <Loader2 className="w-3 h-3 animate-spin" /> Gerando áudio...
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
                {isClinic ? "Prefere agendar no Zap?" : "Prefere continuar no Zap?"}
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

          <form onSubmit={handleSend} className="p-3 bg-white border-t border-slate-200 flex gap-2">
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
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={listening ? "🎙️ Pode falar agora..." : "Pergunte ou clique no microfone..."}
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