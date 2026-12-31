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
  Volume2,
  VolumeX,
  Video,
  VideoOff,
  Square,
  Copy,
  Check,
  Megaphone,
  Camera,
  MessageSquare,
} from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "../../services/api";
import { playHologramChime } from "../../utils/hologramFx";
import { useDialog } from "../ui/DialogProvider";

function getQuickPrompts(businessType) {
  if (businessType === "salon") {
    return [
      "Como está minha agenda de horários hoje?",
      "Cria um post pro Instagram e Status divulgando horários disponíveis essa semana",
      "Adiciona Corte Degradê R$ 40, Barba R$ 30 e Combo Corte+Barba R$ 65",
      "Muda pro Modo Escuro com cor dourada e ativa o layout Capa Impacto",
    ];
  }
  if (businessType === "clinic") {
    return [
      "Como está minha agenda de atendimentos hoje?",
      "Cria um post pro Instagram e Status divulgando nossos exames e agendamento 24h",
      "Adiciona a Dra. Ana Paula, Pediatra CRM-MT 3210, atende seg a sex das 8h às 17h",
      "Muda o visual pro Layout Editorial e coloca aviso de Wi-Fi na faixa da TV",
    ];
  }
  if (businessType === "workshop") {
    return [
      "Quantos carros temos agendados hoje?",
      "Cria um texto pro Status do WhatsApp divulgando revisão e alinhamento",
      "Adiciona Troca de Óleo R$ 190 e Alinhamento 3D R$ 120",
      "Muda pro Modo Escuro com cor âmbar e fecha a oficina por hoje",
    ];
  }
  return [
    "Quanto eu vendi hoje e qual é o item mais pedido?",
    "Cria um texto pro meu Instagram e Status do WhatsApp divulgando nosso cardápio",
    "Muda pro Modo Escuro, cor âmbar e adiciona X-Bacon R$ 32 e Batata R$ 18",
    "Acabou a picanha — pausa a picanha no cardápio!",
  ];
}

export default function AdminAylaBuilder({
  slug,
  companyName,
  businessType = "delivery",
  onCompanyUpdated,
  onUiActions,
}) {
  const dialog = useDialog();
  const [isOpen, setIsOpen] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [showChatBox, setShowChatBox] = useState(false); // false = Modo Presença Pura (Só Ayla + Voz, SEM caixa de chat!)

  function openAylaPresence() {
    setIsClosing(false);
    setShowChatBox(false);
    setIsOpen(true);
    if (autoSpeak) playHologramChime("in");
  }

  function closeAylaSmoothly() {
    if (isClosing) return;
    stopAudio();
    stopListening();
    if (autoSpeak) playHologramChime("out");
    setIsClosing(true);
    setTimeout(() => {
      setIsOpen(false);
      setIsClosing(false);
    }, 480);
  }
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [liveTranscript, setLiveTranscript] = useState("");
  const [lastActionBadges, setLastActionBadges] = useState([]);
  const [lastMarketingCopy, setLastMarketingCopy] = useState("");
  const [copiedFloatingPost, setCopiedFloatingPost] = useState(false);
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [showLiveStage, setShowLiveStage] = useState(true);
  const [loadingAudioIdx, setLoadingAudioIdx] = useState(null);
  const [speakingIdx, setSpeakingIdx] = useState(null);
  const [copiedPostIdx, setCopiedPostIdx] = useState(null);
  const [pendingFile, setPendingFile] = useState(null);
  const [pendingPreviewUrl, setPendingPreviewUrl] = useState("");
  const [imageAction, setImageAction] = useState("menu"); // menu | banner | logo | product

  const recognitionRef = useRef(null);
  const fileInputRef = useRef(null);
  const bottomRef = useRef(null);
  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);
  const audioReqIdRef = useRef(0);
  const talkingVideoRef = useRef(null);
  const badgeTimerRef = useRef(null);

  const isSpeaking = speakingIdx !== null;
  const isPreparingAudio = loadingAudioIdx !== null && !isSpeaking;

  function flashActionBadges(changes, mktCopy = "") {
    if (badgeTimerRef.current) clearTimeout(badgeTimerRef.current);
    const list = Array.isArray(changes) ? changes.slice(0, 3) : [];
    setLastActionBadges(list);
    setLastMarketingCopy(mktCopy || "");
    if (list.length > 0 && !mktCopy) {
      badgeTimerRef.current = setTimeout(() => {
        setLastActionBadges([]);
      }, 6500);
    }
  }

  // Sincronia exata: vídeo da Ayla falando SÓ roda quando o som realmente começou!
  useEffect(() => {
    const vid = talkingVideoRef.current;
    if (!vid) return;
    if (isSpeaking) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [isSpeaking, isOpen, showLiveStage, showChatBox]);

  useEffect(() => {
    stopAudio();
    setMessages([
      {
        sender: "ai",
        text: `Olá! Eu sou a **Ayla**, sua gerente e construtora IA em **${
          companyName || slug
        }** ✨\nPosso **montar/editar o site**, **abrir ou fechar a loja**, **pausar itens esgotados**, **atualizar preços**, **mostrar suas vendas/agenda** e **criar posts pro Instagram e Status** — fale no microfone ou digite!`,
        changes: [],
        marketingCopy: "",
      },
    ]);
  }, [slug]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen]);

  useEffect(() => {
    return () => {
      if (badgeTimerRef.current) clearTimeout(badgeTimerRef.current);
      stopAudio();
      stopListening();
    };
  }, []);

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
      setLoadingAudioIdx(null);
      if ("speechSynthesis" in window) {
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
    stopAudio();
    const SpeechRec =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      dialog.toast({
        title: "Microfone indisponível",
        message: "Seu navegador não suporta ditado por voz. Use Chrome, Edge ou Safari, ou digite o que deseja alterar.",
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

      rec.onstart = () => {
        setListening(true);
        setLiveTranscript("");
      };
      rec.onresult = (event) => {
        let interim = "";
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const t = event.results[i][0].transcript;
          if (event.results[i].isFinal) finalTranscript += t;
          else interim += t;
        }
        const liveTxt = (finalTranscript || interim).trim();
        setLiveTranscript(liveTxt);
        setInput(liveTxt);
      };
      rec.onerror = () => {
        setListening(false);
        setLiveTranscript("");
        recognitionRef.current = null;
      };
      rec.onend = () => {
        setListening(false);
        recognitionRef.current = null;
        if (finalTranscript.trim()) {
          const spoken = finalTranscript.trim();
          setLiveTranscript("");
          sendInstruction(spoken);
          setInput("");
        } else {
          setLiveTranscript("");
        }
      };
      recognitionRef.current = rec;
      rec.start();
    } catch {
      setListening(false);
    }
  }

  function clearPendingImage() {
    if (pendingPreviewUrl) {
      URL.revokeObjectURL(pendingPreviewUrl);
    }
    setPendingFile(null);
    setPendingPreviewUrl("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handlePickFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (pendingPreviewUrl) URL.revokeObjectURL(pendingPreviewUrl);
    setPendingFile(f);
    setPendingPreviewUrl(URL.createObjectURL(f));
    setImageAction("menu");
  }

  async function sendPendingImage() {
    if (!pendingFile || !slug || loading) return;
    stopAudio();

    const actionLabels = {
      menu: "📋 Ler foto do cardápio/tabela e cadastrar itens",
      banner: "🖼️ Usar foto como Banner de Capa",
      logo: "🏷️ Usar foto como Logo da empresa",
      product: "📸 Aplicar foto em produto/serviço",
    };
    const userNote = input.trim();
    const userDisplay = userNote
      ? `${actionLabels[imageAction] || "📷 Foto enviada"}\n"${userNote}"`
      : actionLabels[imageAction] || "📷 Foto enviada";

    const fileToSend = pendingFile;
    const actionToSend = imageAction;

    setMessages((prev) => [...prev, { sender: "user", text: userDisplay }]);
    setInput("");
    clearPendingImage();
    setLoading(true);

    try {
      const formData = new FormData();
      formData.append("file", fileToSend);
      formData.append("instruction", userNote);
      formData.append("action", actionToSend);

      const token = localStorage.getItem("omnisite_token");
      const headers = token ? { Authorization: `Bearer ${token}` } : {};

      const res = await fetch(
        `${API_BASE_URL}/companies/${encodeURIComponent(slug)}/ai-builder/image`,
        {
          method: "POST",
          headers,
          body: formData,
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
              "Não consegui processar essa imagem agora. Tente novamente!",
            changes: [],
            marketingCopy: "",
          },
        ]);
      } else {
        const replyText = data.reply || "Imagem processada e salva com sucesso!";
        const changes = Array.isArray(data.applied_changes)
          ? data.applied_changes
          : [];
        let newIdx = 0;
        setMessages((prev) => {
          newIdx = prev.length;
          return [
            ...prev,
            {
              sender: "ai",
              text: replyText,
              changes,
              marketingCopy: "",
            },
          ];
        });
        if (data.company && onCompanyUpdated) {
          try {
            onCompanyUpdated(data.company);
          } catch {
            // ignore
          }
        }
        if (autoSpeak && replyText) {
          setTimeout(() => speakText(newIdx, replyText), 40);
        }
      }
    } catch {
      if (slug && onCompanyUpdated) {
        try {
          onCompanyUpdated({ slug });
        } catch {
          // ignore
        }
      }
      setMessages((prev) => [
        ...prev,
        {
          sender: "ai",
          text: "A conexão oscilou ao enviar a foto — atualizei o painel pra você conferir se já foi salva!",
          changes: [],
          marketingCopy: "",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  async function sendInstruction(rawText) {
    const text = (rawText ?? input).trim();
    if (!text || !slug || loading) return;

    stopAudio();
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
            marketingCopy: "",
          },
        ]);
      } else {
        const replyText = data.reply || "Alterações salvas com sucesso!";
        const changes = Array.isArray(data.applied_changes)
          ? data.applied_changes
          : [];
        const marketingCopy = String(data.marketing_copy || "").trim();
        let newIdx = 0;
        setMessages((prev) => {
          newIdx = prev.length;
          return [
            ...prev,
            {
              sender: "ai",
              text: replyText,
              changes,
              marketingCopy,
            },
          ];
        });
        if (data.ui_actions && onUiActions) {
          try {
            onUiActions(data.ui_actions);
          } catch {
            // ignore
          }
        }
        if (data.company && onCompanyUpdated) {
          try {
            onCompanyUpdated(data.company);
          } catch {
            // não interrompe a resposta da Ayla se o refresh da tela oscilar
          }
        }
        flashActionBadges(changes, marketingCopy);
        if ((autoSpeak || !showChatBox) && replyText) {
          setTimeout(() => speakText(newIdx, replyText), 40);
        }
      }
    } catch {
      // Mesmo se o sinal do celular oscilar na volta, recarrega a empresa caso o servidor já tenha salvo!
      if (slug && onCompanyUpdated) {
        try {
          onCompanyUpdated({ slug });
        } catch {
          // ignore
        }
      }
      setMessages((prev) => [
        ...prev,
        {
          sender: "ai",
          text: "A conexão do celular oscilou na resposta — atualizei o painel aqui pra você conferir se a alteração já foi salva (se não salvou, é só enviar de novo!).",
          changes: [],
          marketingCopy: "",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function handleCopyMarketing(idx, text) {
    navigator.clipboard?.writeText(text);
    setCopiedPostIdx(idx);
    setTimeout(() => setCopiedPostIdx(null), 2200);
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
    <div className="fixed bottom-4 right-4 sm:bottom-5 sm:right-6 z-50 flex flex-col items-end pointer-events-none">
      {/* MODO 1: PRESENÇA PURA (SÓ AYLA + VOZ — ZERO CAIXA DE CHAT!) */}
      {isOpen && !showChatBox && (
        <div className="flex flex-col items-end ayla-hologram-enter pointer-events-none">
          {/* Pílulas flutuantes discretas APENAS quando ouvindo, executando ou confirmando ação */}
          {(listening || loading || isPreparingAudio || lastActionBadges.length > 0 || lastMarketingCopy) && (
            <div className="pointer-events-auto mb-1 max-w-[270px] sm:max-w-[310px] flex flex-col items-end gap-1.5">
              {listening && (
                <div className="px-3.5 py-2 rounded-2xl bg-rose-950/90 backdrop-blur-md border border-rose-500/60 text-rose-100 text-xs font-bold shadow-xl">
                  🎙️ {liveTranscript ? `"${liveTranscript}"` : "Pode falar seu comando..."}
                </div>
              )}
              {!listening && (loading || isPreparingAudio) && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-950/85 backdrop-blur-md border border-cyan-400/50 text-cyan-200 text-[11px] font-extrabold shadow-xl">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {loading ? "Ayla executando..." : "Preparando voz..."}
                </div>
              )}
              {!listening && !loading && lastActionBadges.length > 0 && (
                <div className="flex flex-col items-end gap-1">
                  {lastActionBadges.map((ch, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-slate-950/88 backdrop-blur-md border border-emerald-400/55 text-emerald-300 text-[11px] font-extrabold shadow-lg"
                    >
                      <CheckCircle2 className="w-3 h-3 shrink-0" /> {ch}
                    </span>
                  ))}
                </div>
              )}
              {lastMarketingCopy && (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(lastMarketingCopy);
                      setCopiedFloatingPost(true);
                      setTimeout(() => setCopiedFloatingPost(false), 2200);
                    }}
                    className="px-3 py-1.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-extrabold shadow-xl inline-flex items-center gap-1 cursor-pointer"
                  >
                    {copiedFloatingPost ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    {copiedFloatingPost ? "Post copiado!" : "Copiar post pronto"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLastMarketingCopy("")}
                    className="p-1.5 rounded-full bg-slate-900/90 text-slate-300 hover:text-white cursor-pointer"
                    title="Fechar aviso"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* AYLA DE CORPO INTEIRO SOLTA EM TAMANHO DESTAQUE DIRETO SOBRE A TELA (Clique nela para falar!) */}
          <div
            onClick={() => (isSpeaking || isPreparingAudio ? stopAudio() : handleToggleMic())}
            title={
              listening
                ? "Clique para parar o microfone"
                : isSpeaking
                ? "Clique para silenciar a Ayla"
                : "Clique na Ayla para falar por voz"
            }
            className="pointer-events-auto relative w-44 h-[370px] sm:w-52 sm:h-[450px] md:w-56 md:h-[490px] cursor-pointer select-none group"
          >
            {/* Aura holográfica suave atrás da silhueta */}
            <div
              className={`pointer-events-none absolute inset-x-6 inset-y-10 rounded-full blur-3xl transition-all duration-500 ${
                listening
                  ? "bg-rose-500/35 scale-105"
                  : isSpeaking
                  ? "bg-cyan-400/30 scale-105"
                  : loading || isPreparingAudio
                  ? "bg-cyan-400/25"
                  : "bg-cyan-500/12 group-hover:bg-cyan-400/20"
              }`}
            />
            <div
              className={`absolute inset-0 ${
                isClosing ? "ayla-beam-out" : "ayla-beam-in"
              }`}
            >
              <video
                preload="auto"
                autoPlay
                loop
                muted
                playsInline
                className={`absolute inset-0 w-full h-full object-contain drop-shadow-[0_14px_26px_rgba(2,6,23,0.42)] transition-opacity duration-200 ${
                  isSpeaking ? "opacity-0" : "opacity-100"
                }`}
              >
                <source src="/media/ayla-fullbody-idle.webm?v=2" type="video/webm" />
                <source src="/media/ayla-fullbody-idle.mp4?v=2" type="video/mp4" />
              </video>
              <video
                ref={talkingVideoRef}
                preload="auto"
                loop
                muted
                playsInline
                className={`absolute inset-0 w-full h-full object-contain drop-shadow-[0_16px_28px_rgba(6,182,212,0.45)] transition-opacity duration-200 ${
                  isSpeaking ? "opacity-100" : "opacity-0"
                }`}
              >
                <source src="/media/ayla-fullbody-talking.webm" type="video/webm" />
                <source src="/media/ayla-fullbody-talking.mp4" type="video/mp4" />
              </video>
            </div>
            {/* Cone de luz holográfica vertical envolvendo a Ayla durante a materialização */}
            {!isClosing && (
              <div className="pointer-events-none absolute bottom-1 left-1/2 w-44 h-[95%] bg-gradient-to-t from-cyan-400/35 via-cyan-300/12 to-transparent blur-md ayla-cone-glow" />
            )}
            {/* Feixe laser ciano materializando a Ayla dos pés à cabeça (e reverso ao fechar!) */}
            <div
              className={`pointer-events-none absolute left-1/2 w-44 h-1.5 rounded-full bg-gradient-to-r from-transparent via-cyan-200 to-transparent shadow-[0_0_24px_rgba(34,211,238,1)] ${
                isClosing ? "ayla-scanline-out" : "ayla-scanline"
              }`}
            />
            {/* Partículas sutis subindo da base holográfica */}
            <div className="pointer-events-none absolute inset-x-3 bottom-2 h-44 overflow-hidden">
              {[
                { left: "22%", delay: "0.1s" },
                { left: "48%", delay: "1.1s" },
                { left: "74%", delay: "0.6s" },
              ].map((pt, i) => (
                <span
                  key={i}
                  style={{ left: pt.left, animationDelay: pt.delay }}
                  className="ayla-particle absolute bottom-0 w-1 h-1 rounded-full bg-cyan-400/80 shadow-[0_0_8px_rgba(34,211,238,0.9)]"
                />
              ))}
            </div>
            {/* Disco holográfico de projeção sob as botas (estilo Blade Runner / Cortana) */}
            <div
              className={`pointer-events-none absolute bottom-0 left-1/2 h-3 rounded-full blur-[2px] transition-all duration-300 ayla-disc-ignite ${
                listening
                  ? "w-36 bg-rose-500/50 shadow-[0_0_22px_rgba(244,63,94,0.85)]"
                  : isSpeaking
                  ? "w-36 bg-cyan-400/55 shadow-[0_0_22px_rgba(34,211,238,0.9)]"
                  : "w-28 bg-cyan-400/35"
              }`}
            />
            <div
              className={`pointer-events-none absolute bottom-1 left-1/2 h-[2px] rounded-full bg-gradient-to-r from-transparent to-transparent transition-all duration-300 ayla-disc-ignite ${
                listening
                  ? "w-40 via-rose-400"
                  : isSpeaking
                  ? "w-40 via-cyan-300"
                  : "w-32 via-cyan-400/80"
              }`}
            />
          </div>

          {/* Barra minimalista flutuante nos pés da Ayla (SEM caixa de chat! Microfone + 1 linha pra digitar no PC sem mic + Chat/Foto + Fechar) */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              stopListening();
              sendInstruction();
            }}
            className="pointer-events-auto -mt-1 flex items-center gap-1.5 bg-slate-950/85 backdrop-blur-md border border-emerald-500/45 p-1.5 rounded-full shadow-2xl w-[min(92vw,340px)]"
          >
            <button
              type="button"
              onClick={handleToggleMic}
              disabled={loading}
              className={`p-2 rounded-full transition cursor-pointer shrink-0 shadow ${
                listening
                  ? "bg-rose-600 hover:bg-rose-500 text-white animate-pulse"
                  : "bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950"
              }`}
              title={listening ? "Parar microfone" : "Falar por voz com a Ayla"}
              aria-label="Falar por voz"
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
              placeholder={
                listening
                  ? "🎙️ Ouvindo..."
                  : "Fale ou digite um comando..."
              }
              className="flex-1 min-w-0 bg-transparent px-1.5 py-1 text-xs text-white placeholder:text-slate-400 outline-none"
            />

            {input.trim() ? (
              <button
                type="submit"
                disabled={loading}
                className="p-2 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 transition cursor-pointer shrink-0"
                title="Enviar comando para a Ayla"
                aria-label="Enviar comando"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            ) : (isSpeaking || isPreparingAudio) ? (
              <button
                type="button"
                onClick={stopAudio}
                className="p-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer shrink-0"
                title="Silenciar voz da Ayla"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : null}

            <button
              type="button"
              onClick={() => setShowChatBox(true)}
              className="p-2 rounded-full bg-slate-800/90 hover:bg-slate-700 text-emerald-300 transition cursor-pointer shrink-0"
              title="Abrir histórico do chat e envio de fotos"
              aria-label="Abrir chat completo"
            >
              <MessageSquare className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={closeAylaSmoothly}
              className="p-2 rounded-full bg-slate-800/90 hover:bg-rose-600 text-slate-300 hover:text-white transition cursor-pointer shrink-0"
              title="Fechar Ayla"
              aria-label="Fechar Ayla"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* MODO 2: AYLA + CHAT & FOTO (Quando o dono clica no ícone 💬 para digitar ou mandar foto de cardápio) */}
      {isOpen && showChatBox && (
        <div className="mb-3 w-[calc(100vw-1.5rem)] sm:w-[430px] max-w-[430px] flex flex-col items-center pointer-events-auto">
          {/* AYLA 100% TRANSPARENTE SOLTA SOBRE A TELA DO PAINEL (Estilo Blade Runner / Cortana — ZERO caixa!) */}
          {showLiveStage && (
            <div className="relative -mb-4 z-10 w-full flex items-end justify-between px-3 pointer-events-none ayla-hologram-enter">
              <div
                onClick={() =>
                  isSpeaking || isPreparingAudio ? stopAudio() : handleToggleMic()
                }
                title={isSpeaking ? "Clique para silenciar" : "Clique para falar um comando"}
                className="pointer-events-auto relative w-40 h-44 sm:w-48 sm:h-52 shrink-0 cursor-pointer select-none"
              >
                {/* Brilho neon sutil atrás da silhueta quando ouvindo ou falando */}
                <div
                  className={`pointer-events-none absolute inset-4 rounded-full blur-2xl transition-all duration-500 ${
                    listening
                      ? "bg-rose-500/35"
                      : isSpeaking
                      ? "bg-emerald-400/35"
                      : loading || isPreparingAudio
                      ? "bg-cyan-400/30"
                      : "bg-emerald-500/15"
                  }`}
                />
                <video
                  preload="auto"
                  autoPlay
                  loop
                  muted
                  playsInline
                  className={`absolute inset-0 w-full h-full object-contain drop-shadow-[0_10px_22px_rgba(2,6,23,0.45)] transition-opacity duration-200 ${
                    isSpeaking ? "opacity-0" : "opacity-100"
                  }`}
                >
                  <source src="/media/ayla-alpha-idle.webm" type="video/webm" />
                  <source src="/media/ayla-stage-idle.mp4?v=2" type="video/mp4" />
                </video>
                <video
                  ref={talkingVideoRef}
                  preload="auto"
                  loop
                  muted
                  playsInline
                  className={`absolute inset-0 w-full h-full object-contain drop-shadow-[0_12px_26px_rgba(16,185,129,0.42)] transition-opacity duration-200 ${
                    isSpeaking ? "opacity-100" : "opacity-0"
                  }`}
                >
                  <source src="/media/ayla-alpha-talking.webm" type="video/webm" />
                  <source src="/media/ayla-stage-talking.mp4" type="video/mp4" />
                </video>
                {/* Linha luminosa Cortana na base */}
                <div className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 w-32 h-1 rounded-full bg-gradient-to-r from-transparent via-emerald-400 to-transparent" />
              </div>

              {/* Pílula flutuante de status + botão rápido de voz ao lado dela (fundo da página livre atrás!) */}
              <div className="pointer-events-auto pb-6 flex flex-col items-end gap-1.5">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider shadow-lg backdrop-blur-md border ${
                    listening
                      ? "bg-rose-950/90 text-rose-200 border-rose-500/60"
                      : isSpeaking
                      ? "bg-emerald-950/90 text-emerald-200 border-emerald-400/60"
                      : isPreparingAudio || loading
                      ? "bg-cyan-950/90 text-cyan-200 border-cyan-400/60"
                      : "bg-slate-950/85 text-emerald-300 border-emerald-500/40"
                  }`}
                >
                  {isPreparingAudio || loading ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        listening ? "bg-rose-400 animate-ping" : "bg-emerald-400 animate-pulse"
                      }`}
                    />
                  )}
                  {listening
                    ? "Ouvindo..."
                    : isSpeaking
                    ? "Falando"
                    : isPreparingAudio
                    ? "Voz..."
                    : loading
                    ? "Executando..."
                    : "Ayla Online"}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleToggleMic}
                    disabled={loading}
                    className={`px-3 py-1.5 rounded-full text-[11px] font-black shadow-xl flex items-center gap-1 transition cursor-pointer ${
                      listening
                        ? "bg-rose-600 hover:bg-rose-500 text-white animate-pulse"
                        : "bg-emerald-500 hover:bg-emerald-400 text-slate-950"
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
                  {(isSpeaking || isPreparingAudio) && (
                    <button
                      type="button"
                      onClick={stopAudio}
                      className="p-1.5 rounded-full bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-white shadow-lg cursor-pointer"
                      title="Silenciar Ayla"
                    >
                      <Square className="w-3 h-3 fill-current" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          <div className="w-full max-h-[60vh] bg-slate-950/95 backdrop-blur-md text-white border-2 border-emerald-500/45 rounded-3xl shadow-2xl shadow-black/70 flex flex-col overflow-hidden">
          {/* Cabeçalho */}
          <div className="px-4 py-2.5 bg-gradient-to-r from-emerald-600 to-teal-600 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="min-w-0">
                <p className="font-black text-sm text-white leading-tight truncate flex items-center gap-1">
                  <Wand2 className="w-3.5 h-3.5 shrink-0" /> Ayla Gerente & Construtora
                </p>
                <p className="text-[11px] font-semibold text-emerald-100 truncate">
                  {companyName || slug} • Voz + Foto + Ação Automática
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setShowChatBox(false)}
                className="px-2 py-1 rounded-xl bg-black/25 hover:bg-black/35 text-white text-[10px] font-extrabold inline-flex items-center gap-1 cursor-pointer transition"
                title="Esconder caixa de texto e deixar só a Ayla por voz na tela"
              >
                <Mic className="w-3 h-3" /> Só Voz
              </button>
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
                title={autoSpeak ? "Voz da Ayla ligada (clique p/ mutar)" : "Ligar voz da Ayla"}
              >
                {autoSpeak ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setShowLiveStage((p) => !p)}
                className={`p-1.5 rounded-xl transition cursor-pointer ${
                  showLiveStage ? "bg-black/20 text-white" : "hover:bg-black/15 text-emerald-100/75"
                }`}
                title={showLiveStage ? "Ocultar holograma da Ayla" : "Mostrar Ayla solta na tela"}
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
                className="p-1.5 rounded-xl hover:bg-black/20 text-white cursor-pointer"
                aria-label="Fechar Ayla Construtora"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Conversa */}
          <div
            className={`p-3.5 space-y-3 ${
              showLiveStage ? "h-[min(30vh,230px)]" : "h-[min(46vh,360px)]"
            } overflow-y-auto bg-slate-950`}
          >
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
                        <Loader2 className="w-3 h-3 animate-spin" /> Preparando voz...
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3 h-3" /> Ouvir resposta
                      </>
                    )}
                  </button>
                )}

                {m.sender === "ai" && m.changes && m.changes.length > 0 && (
                  <div className="mt-2 max-w-[92%] rounded-2xl bg-emerald-500/12 border border-emerald-500/35 p-3 space-y-2">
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

                {m.sender === "ai" && m.marketingCopy && (
                  <div className="mt-2 max-w-[92%] w-full rounded-2xl bg-indigo-500/12 border border-indigo-400/40 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[11px] font-extrabold text-indigo-300 flex items-center gap-1">
                        <Megaphone className="w-3.5 h-3.5" /> Post Pronto (Instagram / Status)
                      </p>
                      <button
                        type="button"
                        onClick={() => handleCopyMarketing(idx, m.marketingCopy)}
                        className="px-2.5 py-1 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white font-extrabold text-[11px] inline-flex items-center gap-1 cursor-pointer transition"
                      >
                        {copiedPostIdx === idx ? (
                          <>
                            <Check className="w-3 h-3" /> Copiado!
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" /> Copiar texto
                          </>
                        )}
                      </button>
                    </div>
                    <p className="text-xs text-slate-100 bg-slate-950/70 rounded-xl p-2.5 border border-slate-800 whitespace-pre-wrap leading-relaxed">
                      {m.marketingCopy}
                    </p>
                  </div>
                )}
              </div>
            ))}

            {messages.length === 1 && (
              <div className="pt-1 space-y-1.5">
                <p className="text-[11px] font-bold text-slate-400 flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-emerald-400" /> Teste um comando agora:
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
                <span>Ayla executando no seu painel...</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Prévia de Foto Selecionada (Cardápio OCR, Banner, Logo ou Produto) */}
          {pendingFile && (
            <div className="px-3 py-2.5 bg-slate-900 border-t border-emerald-500/40 space-y-2">
              <div className="flex items-center gap-2.5">
                {pendingPreviewUrl && (
                  <img
                    src={pendingPreviewUrl}
                    alt="Prévia"
                    className="w-12 h-12 rounded-xl object-cover border border-slate-700 shrink-0"
                  />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-[11px] font-extrabold text-emerald-300 truncate">
                    📷 O que a Ayla deve fazer com esta foto?
                  </p>
                  <p className="text-[10px] text-slate-400 truncate">
                    {pendingFile.name}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={clearPendingImage}
                  className="p-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                  title="Remover foto"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {[
                  { id: "menu", label: "📋 Ler Cardápio" },
                  { id: "banner", label: "🖼️ Banner" },
                  { id: "logo", label: "🏷️ Logo" },
                  { id: "product", label: "📸 Foto Item" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setImageAction(opt.id)}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      imageAction === opt.id
                        ? "bg-emerald-500 text-slate-950 shadow"
                        : "bg-slate-800 hover:bg-slate-700 text-slate-300"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Entrada texto + foto + microfone */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              stopListening();
              if (pendingFile) {
                sendPendingImage();
              } else {
                sendInstruction();
              }
            }}
            className="p-3 bg-slate-900 border-t border-slate-800 flex items-center gap-1.5"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handlePickFile}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading}
              className={`p-2.5 rounded-xl font-bold transition cursor-pointer ${
                pendingFile
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
              }`}
              title="Enviar foto de cardápio impresso, logo, banner ou produto"
              aria-label="Enviar foto para a Ayla"
            >
              <Camera className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleToggleMic}
              disabled={loading}
              className={`p-2.5 rounded-xl font-bold transition cursor-pointer ${
                listening
                  ? "bg-rose-600 text-white animate-pulse"
                  : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
              }`}
              title={listening ? "Parar microfone" : "Falar comando para a Ayla"}
            >
              {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                pendingFile
                  ? imageAction === "product"
                    ? "Digite o nome do item (ex: Picanha)..."
                    : "Opcional: observação — clique Enviar!"
                  : listening
                  ? "🎙️ Pode falar seu comando agora..."
                  : "Fale, digite ou mande foto (📷)..."
              }
              className="flex-1 min-w-0 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 outline-none text-xs sm:text-sm text-white"
            />
            <button
              type="submit"
              disabled={loading || (!input.trim() && !pendingFile)}
              className="p-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black transition cursor-pointer"
              aria-label="Enviar pedido para Ayla"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
          </div>
        </div>
      )}

      {/* Botão Flutuante Ayla Super IA (oculto quando ela já está de pé em Modo Presença Pura) */}
      {(!isOpen || showChatBox) && (
        <button
          type="button"
          onClick={() => {
            if (isOpen) {
              closeAylaSmoothly();
            } else {
              openAylaPresence();
            }
          }}
          className="pointer-events-auto group flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 rounded-full bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 font-black text-xs sm:text-sm shadow-2xl shadow-emerald-500/35 transition cursor-pointer"
        >
          <span className="relative shrink-0">
            <img
              src="/media/ayla-avatar.jpg"
              alt="Ayla Super IA"
              className="w-9 h-9 rounded-full object-cover border-2 border-slate-950/70 shadow"
            />
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-200 border-2 border-slate-950 animate-pulse" />
          </span>
          <span className="flex items-center gap-1">
            <Wand2 className="w-3.5 h-3.5" />
            {isOpen ? "Fechar Ayla" : "Ayla Gerente IA"}
          </span>
        </button>
      )}
    </div>
  );
}
