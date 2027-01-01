import { useState, useEffect, useRef } from "react";
import {
  MessageCircle,
  QrCode,
  Cloud,
  FlaskConical,
  Save,
  RefreshCw,
  Send,
  Mic,
  Square,
  PhoneMissed,
  PauseCircle,
  PlayCircle,
  Copy,
  Check,
  UserCheck,
  Upload,
  MapPin,
  Volume2,
  Loader2,
  Camera,
} from "lucide-react";
import { API_BASE_URL, getAuthHeaders } from "../../services/api";
import { useDialog } from "../ui/DialogProvider";

const PROVIDERS = [
  {
    id: "simulator",
    label: "Simulador Local",
    desc: "Teste texto, áudio, ligação e pedidos sem precisar de chip",
    icon: FlaskConical,
  },
  {
    id: "evolution",
    label: "Evolution API (QR Code)",
    desc: "Dono conecta lendo QR Code e mantém o celular funcionando",
    icon: QrCode,
  },
  {
    id: "cloud_api",
    label: "Meta Cloud API (Oficial)",
    desc: "Conexão oficial direta na Meta (zero risco de bloqueio)",
    icon: Cloud,
  },
];

export default function WhatsAppTab({ companies, defaultSlug, role, syncTick = 0 }) {
  const dialog = useDialog();
  const [platformChannel, setPlatformChannel] = useState(null);
  const [selectedSlug, setSelectedSlug] = useState(defaultSlug || companies[0]?.slug || "");
  const [config, setConfig] = useState({
    whatsapp_enabled: false,
    whatsapp_provider: "simulator",
    whatsapp_instance: "",
    whatsapp_instance_2: "",
    whatsapp_evolution_url: "",
    whatsapp_evolution_key: "",
    whatsapp_phone_number_id: "",
    whatsapp_access_token: "",
    whatsapp_verify_token: "",
    whatsapp_pause_minutes: 30,
    whatsapp_audio_reply_mode: "never",
    whatsapp_call_auto_reply:
      "Olá! Não atendemos ligações por aqui, mas pode mandar um áudio ou texto que eu anoto seu pedido em segundos!",
    evolution_webhook_path: "",
    cloud_webhook_path: "",
  });
  const [statusInfo, setStatusInfo] = useState(null);
  const [qrData, setQrData] = useState(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState({ type: "", text: "" });
  const [copiedKey, setCopiedKey] = useState("");

  // Conversas & Simulador
  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [simPhone, setSimPhone] = useState("5565999990001");
  const [simName, setSimName] = useState("João Cliente");
  const [simInput, setSimInput] = useState("");
  const [humanInput, setHumanInput] = useState("");
  const [sending, setSending] = useState(false);
  const [lastOrderCreated, setLastOrderCreated] = useState(null);

  // Gravação de áudio pelo microfone
  const [recording, setRecording] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState(null);
  const [loadingTtsId, setLoadingTtsId] = useState(null);
  const ttsAudioRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const imageInputRef = useRef(null);

  function stopTts() {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current = null;
    }
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeakingMsgId(null);
    setLoadingTtsId(null);
  }

  async function handlePlayMessageAudio(msgId, text) {
    if (speakingMsgId === msgId || loadingTtsId === msgId) {
      stopTts();
      return;
    }
    stopTts();
    setLoadingTtsId(msgId);
    try {
      const res = await fetch(`${API_BASE_URL}/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!res.ok) throw new Error("TTS indisponível");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      ttsAudioRef.current = audio;
      audio.onended = () => setSpeakingMsgId(null);
      audio.onerror = () => setSpeakingMsgId(null);
      setLoadingTtsId(null);
      setSpeakingMsgId(msgId);
      await audio.play();
    } catch {
      setLoadingTtsId(null);
      if ("speechSynthesis" in window) {
        const utter = new SpeechSynthesisUtterance(String(text).replace(/[*_`#>]+/g, ""));
        utter.lang = "pt-BR";
        utter.onend = () => setSpeakingMsgId(null);
        setSpeakingMsgId(msgId);
        window.speechSynthesis.speak(utter);
      }
    }
  }
  const audioChunksRef = useRef([]);
  const fileInputRef = useRef(null);

  const channelOptions = platformChannel
    ? [platformChannel, ...companies.filter((c) => c.slug !== platformChannel.slug)]
    : companies;
  const isPlatformAyla = selectedSlug === "cibercosmos-ia";

  useEffect(() => {
    if (role !== "admin") return;
    let active = true;
    fetch(`${API_BASE_URL}/whatsapp/platform/ensure`, {
      method: "POST",
      headers: getAuthHeaders(),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.slug) return;
        setPlatformChannel(data);
        if (!selectedSlug) setSelectedSlug(data.slug);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [role]);

  useEffect(() => {
    if (!selectedSlug && channelOptions.length > 0) {
      setSelectedSlug(channelOptions[0].slug);
    }
  }, [companies, platformChannel, selectedSlug]);

  useEffect(() => {
    if (!selectedSlug) return;
    setQrData(null);
    setFeedback({ type: "", text: "" });
    setActiveConvId(null);
    setMessages([]);
    setLastOrderCreated(null);
    loadAll();
  }, [selectedSlug]);

  // Re-sincroniza as configurações do WhatsApp em tempo real quando a Ayla alterar pelo painel!
  useEffect(() => {
    if (!selectedSlug || syncTick <= 0) return;
    loadConfig();
  }, [syncTick]);

  useEffect(() => {
    if (!selectedSlug || !activeConvId) return;
    loadMessages(activeConvId);
  }, [activeConvId, selectedSlug]);

  async function loadAll() {
    await Promise.all([loadConfig(), loadStatus(), loadConversations()]);
  }

  async function loadConfig() {
    const res = await fetch(`${API_BASE_URL}/companies/${selectedSlug}/whatsapp/config`, {
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      setConfig(await res.json());
    }
  }

  async function loadStatus() {
    const res = await fetch(`${API_BASE_URL}/companies/${selectedSlug}/whatsapp/status`, {
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      setStatusInfo(await res.json());
    }
  }

  async function loadConversations(selectId = null) {
    const res = await fetch(`${API_BASE_URL}/companies/${selectedSlug}/whatsapp/conversations`, {
      headers: getAuthHeaders(),
    });
    if (!res.ok) return;
    const list = await res.json();
    setConversations(list);
    if (selectId) {
      setActiveConvId(selectId);
    } else if (!activeConvId && list.length > 0) {
      setActiveConvId(list[0].id);
      setSimPhone(list[0].customer_phone);
      setSimName(list[0].customer_name);
    }
  }

  async function loadMessages(convId) {
    const res = await fetch(
      `${API_BASE_URL}/companies/${selectedSlug}/whatsapp/conversations/${convId}/messages`,
      { headers: getAuthHeaders() }
    );
    if (res.ok) {
      setMessages(await res.json());
    }
  }

  async function handleSaveConfig(e) {
    e.preventDefault();
    setSaving(true);
    setFeedback({ type: "", text: "" });
    try {
      const res = await fetch(`${API_BASE_URL}/companies/${selectedSlug}/whatsapp/config`, {
        method: "PUT",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          whatsapp_enabled: config.whatsapp_enabled,
          whatsapp_provider: config.whatsapp_provider,
          whatsapp_instance: config.whatsapp_instance,
          whatsapp_instance_2: config.whatsapp_instance_2 || "",
          whatsapp_evolution_url: config.whatsapp_evolution_url,
          whatsapp_evolution_key: config.whatsapp_evolution_key,
          whatsapp_phone_number_id: config.whatsapp_phone_number_id,
          whatsapp_access_token: config.whatsapp_access_token,
          whatsapp_verify_token: config.whatsapp_verify_token,
          whatsapp_pause_minutes: Number(config.whatsapp_pause_minutes) || 30,
          whatsapp_audio_reply_mode: config.whatsapp_audio_reply_mode || "never",
          whatsapp_call_auto_reply: config.whatsapp_call_auto_reply,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "error", text: data.detail || "Erro ao salvar configuração." });
      } else {
        setConfig(data);
        setFeedback({ type: "ok", text: "✅ Configurações de WhatsApp salvas com sucesso!" });
        loadStatus();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateQR(slot = 1) {
    setQrData({
      loading: true,
      slot,
      message:
        slot === 2
          ? "Gerando QR Code do 2º WhatsApp (Fixo / 2º Número)..."
          : "Conectando WhatsApp Principal à Evolution API...",
    });
    const res = await fetch(
      `${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}/whatsapp/evolution/qrcode?slot=${slot}`,
      {
        method: "POST",
        headers: getAuthHeaders(),
      }
    );
    const data = await res.json();
    setQrData({ ...data, slot });
    loadConfig();
    loadStatus();
  }

  async function handleSimulateText(e) {
    e.preventDefault();
    if (!simInput.trim() || sending) return;
    setSending(true);
    setLastOrderCreated(null);
    try {
      const res = await fetch(`${API_BASE_URL}/companies/${selectedSlug}/whatsapp/simulate`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          customer_phone: simPhone,
          customer_name: simName,
          message: simInput.trim(),
          event_type: "text",
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setSimInput("");
        if (data.created_order) setLastOrderCreated(data.created_order);
        await loadConversations(data.conversation_id);
        if (data.conversation_id) await loadMessages(data.conversation_id);
      }
    } finally {
      setSending(false);
    }
  }

  async function handleSimulateCall() {
    if (sending) return;
    setSending(true);
    try {
      const res = await fetch(`${API_BASE_URL}/companies/${selectedSlug}/whatsapp/simulate`, {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({
          customer_phone: simPhone,
          customer_name: simName,
          event_type: "call",
        }),
      });
      const data = await res.json();
      if (res.ok) {
        await loadConversations(data.conversation_id);
        if (data.conversation_id) await loadMessages(data.conversation_id);
      }
    } finally {
      setSending(false);
    }
  }

  async function handleSimulateLocation() {
    setSending(true);
    setLastOrderCreated(null);
    const sendCoords = async (latitude, longitude) => {
      try {
        const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}/whatsapp/simulate`, {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({
            customer_phone: simPhone,
            customer_name: simName,
            event_type: "location",
            latitude,
            longitude,
          }),
        });
        const data = await res.json();
        if (res.ok) {
          if (data.created_order) setLastOrderCreated(data.created_order);
          await loadConversations(data.conversation_id);
          if (data.conversation_id) await loadMessages(data.conversation_id);
        }
      } finally {
        setSending(false);
      }
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => sendCoords(pos.coords.latitude, pos.coords.longitude),
        () => sendCoords(-15.6014, -56.0979), // Fallback Cuiabá/MT se navegador bloquear GPS
        { timeout: 5000 }
      );
    } else {
      await sendCoords(-15.6014, -56.0979);
    }
  }

  async function uploadAudioBlob(blob, filename = "audio.webm") {
    setSending(true);
    setLastOrderCreated(null);
    try {
      const formData = new FormData();
      formData.append("file", blob, filename);
      formData.append("customer_phone", simPhone);
      formData.append("customer_name", simName);
      const token = localStorage.getItem("omnisite_token");
      const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}/whatsapp/simulate-audio`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const data = await res.json();
      if (res.ok) {
        if (data.created_order) setLastOrderCreated(data.created_order);
        await loadConversations(data.conversation_id);
        if (data.conversation_id) await loadMessages(data.conversation_id);
      }
    } finally {
      setSending(false);
    }
  }

  async function uploadImageFile(file) {
    setSending(true);
    setLastOrderCreated(null);
    try {
      const formData = new FormData();
      formData.append("file", file, file.name || "guia.jpg");
      formData.append("caption", simInput.trim());
      formData.append("customer_phone", simPhone);
      formData.append("customer_name", simName);
      const token = localStorage.getItem("omnisite_token");
      const res = await fetch(`${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}/whatsapp/simulate-image`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const data = await res.json();
      if (res.ok) {
        setSimInput("");
        if (data.created_order) setLastOrderCreated(data.created_order);
        await loadConversations(data.conversation_id);
        if (data.conversation_id) await loadMessages(data.conversation_id);
      }
    } finally {
      setSending(false);
    }
  }

  async function toggleRecording() {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = recorder.mimeType || "audio/webm";
        const blob = new Blob(audioChunksRef.current, { type: mime });
        await uploadAudioBlob(blob, "gravacao.webm");
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setRecording(true);
    } catch {
      dialog.toast({
        title: "Microfone indisponível",
        message: "Não foi possível acessar o microfone. Você também pode enviar um arquivo de áudio clicando no botão de upload.",
        tone: "warning",
      });
    }
  }

  async function handleTogglePause(conv) {
    const res = await fetch(
      `${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}/whatsapp/conversations/${conv.id}/pause`,
      {
        method: "POST",
        headers: getAuthHeaders(),
        body: JSON.stringify({ paused: !conv.is_ai_paused }),
      }
    );
    if (res.ok) {
      await loadConversations(conv.id);
    }
  }

  async function handleResumeAndContinue(conv) {
    if (sending) return;
    setSending(true);
    setLastOrderCreated(null);
    try {
      const res = await fetch(
        `${API_BASE_URL}/companies/${encodeURIComponent(selectedSlug)}/whatsapp/conversations/${conv.id}/resume-and-continue`,
        {
          method: "POST",
          headers: getAuthHeaders(),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (data.created_order) setLastOrderCreated(data.created_order);
        await loadConversations(conv.id);
        await loadMessages(conv.id);
      } else {
        dialog.toast({
          title: "Não foi possível retomar",
          message: data.detail || "Não foi possível retomar e continuar o pedido.",
          tone: "error",
        });
      }
    } finally {
      setSending(false);
    }
  }

  async function handleManualReply(e) {
    e.preventDefault();
    if (!activeConvId || !humanInput.trim() || sending) return;
    setSending(true);
    try {
      const res = await fetch(
        `${API_BASE_URL}/companies/${selectedSlug}/whatsapp/conversations/${activeConvId}/reply`,
        {
          method: "POST",
          headers: getAuthHeaders(),
          body: JSON.stringify({ text: humanInput.trim() }),
        }
      );
      if (res.ok) {
        setHumanInput("");
        await loadConversations(activeConvId);
        await loadMessages(activeConvId);
      }
    } finally {
      setSending(false);
    }
  }

  function copyWebhook(path, key) {
    const full = `${window.location.origin}${path}`;
    navigator.clipboard?.writeText(full);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 2000);
  }

  const activeConv = conversations.find((c) => c.id === activeConvId);

  if (!selectedSlug) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 text-sm">
        Cadastre ou selecione uma empresa primeiro para configurar o WhatsApp IA.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <MessageCircle className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">Atendimento IA no WhatsApp</h2>
            <p className="text-xs text-slate-500">
              Cada loja escolhe seu conector (QR Code, Meta Oficial ou Simulador), lê texto/áudio e cria pedidos sozinha.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {role === "admin" && channelOptions.length > 0 && (
            <select
              value={selectedSlug}
              onChange={(e) => setSelectedSlug(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
            >
              {channelOptions.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={loadAll}
            className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700"
            title="Atualizar status e conversas"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {isPlatformAyla && (
        <div className="bg-gradient-to-r from-emerald-950 via-slate-900 to-cyan-950 text-white rounded-2xl border border-emerald-500/40 p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="space-y-0.5">
            <p className="text-sm font-extrabold text-emerald-300">
              ✨ Canal Oficial da Plataforma — Atendente Ayla Vendedora (CiberCosmos IA)
            </p>
            <p className="text-xs text-slate-300">
              Este canal usa o cérebro comercial oficial da Ayla (R$ 100/mês • 0% comissão • 15 dias grátis • captura leads direto na aba Interessados) e fica oculto no Marketplace público.
            </p>
          </div>
          <span className="text-[11px] font-bold px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
            🤖 Ayla Comercial Ativa
          </span>
        </div>
      )}

      {/* Configuração por Loja */}
      <form onSubmit={handleSaveConfig} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={config.whatsapp_enabled}
              onChange={(e) => setConfig({ ...config, whatsapp_enabled: e.target.checked })}
              className="w-5 h-5 accent-emerald-600 rounded"
            />
            <div>
              <p className="font-bold text-slate-900 text-sm">Ativar IA no WhatsApp desta loja</p>
              <p className="text-xs text-slate-500">
                Quando ativo, mensagens e áudios recebidos nos webhooks são respondidos automaticamente.
              </p>
            </div>
          </label>

          {statusInfo && (
            <span
              className={`text-xs font-bold px-3 py-1.5 rounded-full ${
                statusInfo.connected
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {statusInfo.connected ? "● Conectado / Pronto" : "● Pendente"} — {statusInfo.state}
            </span>
          )}
        </div>

        {/* Seletor de Provedor (somente Admin da plataforma) */}
        {role === "admin" && (
          <div>
            <p className="text-xs font-bold uppercase text-slate-400 mb-3">Escolha o conector desta loja</p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {PROVIDERS.map((p) => {
                const Icon = p.icon;
                const selected = config.whatsapp_provider === p.id;
                return (
                  <button
                    type="button"
                    key={p.id}
                    onClick={() => setConfig({ ...config, whatsapp_provider: p.id })}
                    className={`text-left p-4 rounded-xl border-2 transition ${
                      selected
                        ? "border-emerald-500 bg-emerald-50/60"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    }`}
                  >
                    <div className="flex items-center gap-2 font-bold text-sm text-slate-900">
                      <Icon className={`w-4 h-4 ${selected ? "text-emerald-600" : "text-slate-500"}`} />
                      {p.label}
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{p.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Campos Evolution API */}
        {config.whatsapp_provider === "evolution" && (
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-4">
            {role === "admin" ? (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Instância 1 (Principal)</label>
                    <input
                      value={config.whatsapp_instance}
                      onChange={(e) => setConfig({ ...config, whatsapp_instance: e.target.value })}
                      placeholder={selectedSlug}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">Instância 2 (Fixo / 2º Zap)</label>
                    <input
                      value={config.whatsapp_instance_2 || ""}
                      onChange={(e) => setConfig({ ...config, whatsapp_instance_2: e.target.value })}
                      placeholder="Auto (opcional)"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">URL da Evolution API</label>
                    <input
                      value={config.whatsapp_evolution_url}
                      onChange={(e) => setConfig({ ...config, whatsapp_evolution_url: e.target.value })}
                      placeholder="http://localhost:8080 (ou vazio p/ .env)"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-600 mb-1">API Key Evolution</label>
                    <input
                      type="password"
                      value={config.whatsapp_evolution_key}
                      onChange={(e) => setConfig({ ...config, whatsapp_evolution_key: e.target.value })}
                      placeholder="Opcional se definida no .env"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
                  <div className="text-xs text-slate-600 flex items-center gap-2">
                    <span className="font-bold">Webhook Evolution:</span>
                    <code className="bg-white px-2 py-1 rounded border border-slate-200">
                      {config.evolution_webhook_path}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyWebhook(config.evolution_webhook_path, "evo")}
                      className="p-1 rounded hover:bg-slate-200"
                    >
                      {copiedKey === "evo" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleGenerateQR(1)}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                    >
                      <QrCode className="w-4 h-4" /> QR Code • Número 1
                    </button>
                    <button
                      type="button"
                      onClick={() => handleGenerateQR(2)}
                      className="px-4 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
                      title="Conectar um 2º número simultâneo (ex: número fixo no WhatsApp Business)"
                    >
                      <QrCode className="w-4 h-4" /> QR Code • 2º Número (Fixo/Extra)
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Cartão WhatsApp 1 (Principal) */}
                <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-extrabold text-slate-900">📱 WhatsApp 1 (Principal)</p>
                      {statusInfo && (
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                            statusInfo.connected
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {statusInfo.connected ? "● Conectado" : "● Aguardando"}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Escaneie no WhatsApp principal em <strong>Aparelhos conectados → Conectar aparelho</strong>.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleGenerateQR(1)}
                    className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <QrCode className="w-4 h-4" /> Gerar QR Code (Número 1)
                  </button>
                </div>

                {/* Cartão WhatsApp 2 (2º Número Simultâneo — Fixo ou 2º Celular) */}
                <div className="bg-white rounded-xl border border-cyan-200 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-extrabold text-slate-900">☎️ WhatsApp 2 (Fixo / Extra)</p>
                      <span
                        className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                          statusInfo?.secondary?.connected
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {statusInfo?.secondary?.connected ? "● Conectado" : "Opcional"}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-1">
                      Quer a mesma IA atendendo em <strong>2 números ao mesmo tempo</strong> (ex: celular + fixo)? Gere o 2º QR Code aqui!
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleGenerateQR(2)}
                    className="w-full py-2.5 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-extrabold shadow flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <QrCode className="w-4 h-4" /> Gerar QR Code (2º Número)
                  </button>
                </div>
              </div>
            )}

            {statusInfo?.secondary && role === "admin" && (
              <div className="text-xs font-semibold flex items-center gap-2 text-slate-700 bg-white px-3 py-2 rounded-lg border border-cyan-200">
                <span className={statusInfo.secondary.connected ? "text-emerald-600" : "text-amber-600"}>
                  ● 2º Número ({statusInfo.secondary.instance}):
                </span>
                <span>{statusInfo.secondary.message}</span>
              </div>
            )}

            {qrData && (
              <div className="bg-white rounded-xl border-2 border-emerald-200 p-4 flex flex-col items-center gap-2 text-center">
                <span className="px-3 py-0.5 rounded-full bg-slate-900 text-emerald-300 text-[11px] font-extrabold">
                  {qrData.slot === 2
                    ? "☎️ QR Code do 2º WhatsApp (Fixo / Número Extra)"
                    : "📱 QR Code do WhatsApp 1 (Principal)"}
                </span>
                <p className="text-xs font-semibold text-slate-700">{qrData.message}</p>
                {qrData.qrcode_base64 && (
                  <img src={qrData.qrcode_base64} alt="QR Code WhatsApp" className="w-52 h-52 border rounded-lg" />
                )}
                {qrData.pairing_code && (
                  <p className="text-xs font-mono bg-slate-100 px-3 py-1 rounded">
                    Código de pareamento: <strong>{qrData.pairing_code}</strong>
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Campos Meta Cloud API (somente Admin da plataforma) */}
        {role === "admin" && config.whatsapp_provider === "cloud_api" && (
          <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Phone Number ID (Meta)</label>
                <input
                  value={config.whatsapp_phone_number_id}
                  onChange={(e) => setConfig({ ...config, whatsapp_phone_number_id: e.target.value })}
                  placeholder="Ex: 123456789012345"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Verify Token (Webhook)</label>
                <input
                  value={config.whatsapp_verify_token}
                  onChange={(e) => setConfig({ ...config, whatsapp_verify_token: e.target.value })}
                  placeholder={`omnisite-${selectedSlug}`}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-600 mb-1">Access Token (Meta)</label>
                <input
                  type="password"
                  value={config.whatsapp_access_token}
                  onChange={(e) => setConfig({ ...config, whatsapp_access_token: e.target.value })}
                  placeholder="EAAG..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                />
              </div>
            </div>

            <div className="text-xs text-slate-600 flex items-center gap-2 pt-2 border-t border-slate-200">
              <span className="font-bold">Webhook Meta Cloud:</span>
              <code className="bg-white px-2 py-1 rounded border border-slate-200">
                {config.cloud_webhook_path}
              </code>
              <button
                type="button"
                onClick={() => copyWebhook(config.cloud_webhook_path, "cloud")}
                className="p-1 rounded hover:bg-slate-200"
              >
                {copiedKey === "cloud" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
          </div>
        )}

        {/* Travas de segurança (Pausa Humana + Resposta em Áudio + Auto-resposta de Ligação) */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Pausa automática p/ humano (min)
            </label>
            <input
              type="number"
              min="1"
              max="1440"
              value={config.whatsapp_pause_minutes}
              onChange={(e) => setConfig({ ...config, whatsapp_pause_minutes: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Resposta por Áudio (Voz IA PT-BR)
            </label>
            <select
              value={config.whatsapp_audio_reply_mode || "never"}
              onChange={(e) => setConfig({ ...config, whatsapp_audio_reply_mode: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="never">Somente texto (padrão)</option>
              <option value="when_audio">Texto + áudio quando cliente mandar áudio</option>
              <option value="always">Sempre enviar texto + áudio</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">
              Mensagem automática se tentar ligar
            </label>
            <input
              value={config.whatsapp_call_auto_reply}
              onChange={(e) => setConfig({ ...config, whatsapp_call_auto_reply: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          {feedback.text ? (
            <p className={`text-xs font-bold ${feedback.type === "error" ? "text-rose-600" : "text-emerald-700"}`}>
              {feedback.text}
            </p>
          ) : (
            <span className="text-xs text-slate-400">{statusInfo?.message}</span>
          )}
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold flex items-center gap-2 shadow"
          >
            <Save className="w-4 h-4" /> {saving ? "Salvando..." : "Salvar Configurações"}
          </button>
        </div>
      </form>

      {/* Simulador ao Vivo + Conversas & Controle Humano */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Lista de conversas */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 flex flex-col gap-3">
          <div>
            <h3 className="font-extrabold text-slate-900 text-sm">Conversas WhatsApp</h3>
            <p className="text-xs text-slate-500">Clique para ver, pausar a IA ou responder manualmente.</p>
          </div>

          <div className="grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
            <input
              value={simName}
              onChange={(e) => setSimName(e.target.value)}
              placeholder="Nome cliente"
              className="px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
            />
            <input
              value={simPhone}
              onChange={(e) => setSimPhone(e.target.value)}
              placeholder="5565999990001"
              className="px-2 py-1.5 rounded-lg border border-slate-300 text-xs bg-white font-mono"
            />
          </div>

          <div className="divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
            {conversations.length === 0 ? (
              <p className="text-xs text-slate-400 py-8 text-center">
                Nenhuma conversa ainda. Envie uma mensagem no simulador ao lado!
              </p>
            ) : (
              conversations.map((c) => (
                <button
                  key={c.id}
                  onClick={() => {
                    setActiveConvId(c.id);
                    setSimPhone(c.customer_phone);
                    setSimName(c.customer_name);
                  }}
                  className={`w-full text-left py-3 px-2.5 rounded-xl transition ${
                    activeConvId === c.id ? "bg-emerald-50 border border-emerald-200" : "hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-xs text-slate-900 truncate">{c.customer_name}</span>
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        c.is_ai_paused ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                      }`}
                    >
                      {c.is_ai_paused ? "Pausada" : "IA Ativa"}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400">{c.customer_phone}</p>
                  <p className="text-xs text-slate-600 truncate mt-1">{c.last_message}</p>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Janela estilo WhatsApp */}
        <div className="lg:col-span-2 bg-white rounded-2xl shadow-sm border border-slate-200 flex flex-col overflow-hidden">
          <div className="bg-emerald-700 text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="font-bold text-sm">{activeConv?.customer_name || simName}</p>
              <p className="text-[11px] text-emerald-100 font-mono">{activeConv?.customer_phone || simPhone}</p>
            </div>
            {activeConv && (
              <div className="flex flex-wrap items-center gap-2">
                {activeConv.is_ai_paused ? (
                  <>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => handleResumeAndContinue(activeConv)}
                      className="px-3 py-1.5 rounded-lg text-xs font-extrabold flex items-center gap-1.5 transition bg-emerald-400 hover:bg-emerald-300 text-slate-950 shadow cursor-pointer disabled:opacity-60"
                      title="Despausa a IA agora e faz ela ler o que o humano respondeu para continuar/fechar o pedido automaticamente"
                    >
                      <PlayCircle className="w-4 h-4" /> {sending ? "Retomando..." : "Retomar IA e Continuar Pedido"}
                    </button>
                    <button
                      type="button"
                      disabled={sending}
                      onClick={() => handleTogglePause(activeConv)}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition bg-white/15 hover:bg-white/25 text-white cursor-pointer"
                      title="Apenas despausa a IA sem enviar mensagem agora (pronta para o próximo pedido)"
                    >
                      <PlayCircle className="w-4 h-4" /> Só Retomar IA
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleTogglePause(activeConv)}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition bg-amber-400 hover:bg-amber-300 text-slate-900 cursor-pointer"
                  >
                    <PauseCircle className="w-4 h-4" /> Pausar IA (Assumir Humano)
                  </button>
                )}
              </div>
            )}
          </div>

          {activeConv?.is_ai_paused && (
            <div className="bg-amber-50 border-b border-amber-200 px-5 py-2 text-[11px] text-amber-900 font-semibold flex flex-wrap items-center justify-between gap-2">
              <span>
                ⏸️ IA pausada após interferência humana. Use <strong>"Retomar IA e Continuar Pedido"</strong> pra IA ler sua resposta e fechar o pedido, ou <strong>"Só Retomar IA"</strong> pra deixar pronta pro próximo pedido!
              </span>
            </div>
          )}

          {lastOrderCreated && (
            <div className="bg-emerald-50 border-b border-emerald-200 px-5 py-2.5 text-xs text-emerald-900 font-semibold">
              🎉 Pedido #{lastOrderCreated.id} criado automaticamente pela IA ({lastOrderCreated.total_display || "total no pedido"}) — já está visível na aba <strong>Pedidos ao Vivo</strong>!
            </div>
          )}

          {/* Mensagens */}
          <div className="flex-1 bg-[#efeae2] p-4 space-y-2.5 min-h-[280px] max-h-[360px] overflow-y-auto">
            {messages.length === 0 ? (
              <div className="text-center text-xs text-slate-500 py-14">
                Simule uma mensagem de texto, grave um áudio ou clique em <strong>Simular Ligação</strong> abaixo!
              </div>
            ) : (
              messages.map((m) => {
                const isUser = m.sender === "user";
                const isSystem = m.sender === "system";
                const isHuman = m.sender === "human_agent";
                return (
                  <div key={m.id} className={`flex ${isUser ? "justify-start" : "justify-end"}`}>
                    <div
                      className={`max-w-[82%] rounded-xl px-3.5 py-2 text-xs shadow-xs whitespace-pre-wrap ${
                        isUser
                          ? "bg-white text-slate-800"
                          : isSystem
                          ? "bg-amber-100 text-amber-900 border border-amber-200"
                          : isHuman
                          ? "bg-blue-600 text-white"
                          : "bg-[#d9fdd3] text-slate-900"
                      }`}
                    >
                      <p className="text-[10px] font-bold opacity-70 mb-0.5">
                        {isUser
                          ? "Cliente"
                          : isSystem
                          ? "Aviso de Status"
                          : isHuman
                          ? "Atendente Humano (Dono)"
                          : "Atendente IA"}
                      </p>
                      <div>
                        {String(m.text || "")
                          .split(/(https?:\/\/[^\s]+)/g)
                          .map((part, idx) =>
                            /^https?:\/\//i.test(part) ? (
                              <a
                                key={idx}
                                href={part.replace(/[),.;!?]+$/, "")}
                                target="_blank"
                                rel="noreferrer"
                                className={`underline font-semibold break-all ${
                                  isHuman ? "text-white" : "text-blue-700 hover:text-blue-900"
                                }`}
                              >
                                {part}
                              </a>
                            ) : (
                              <span key={idx}>{part}</span>
                            )
                          )}
                      </div>
                      {!isUser && (
                        <div className="mt-1.5 flex justify-end">
                          <button
                            type="button"
                            onClick={() => handlePlayMessageAudio(m.id, m.text)}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/10 hover:bg-black/15 text-[10px] font-bold cursor-pointer"
                            title="Ouvir esta resposta com voz da IA"
                          >
                            {loadingTtsId === m.id ? (
                              <>
                                <Loader2 className="w-3 h-3 animate-spin" /> Gerando...
                              </>
                            ) : speakingMsgId === m.id ? (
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
                  </div>
                );
              })
            )}
          </div>

          {/* Controles do Simulador (Cliente) */}
          <div className="p-3 bg-slate-50 border-t border-slate-200 space-y-2.5">
            <form onSubmit={handleSimulateText} className="flex flex-wrap items-center gap-2">
              <input
                value={simInput}
                onChange={(e) => setSimInput(e.target.value)}
                placeholder="Simular mensagem do CLIENTE (ex: quero 2 espetos na Rua X, pago no Pix)..."
                className="flex-1 min-w-[200px] px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white"
              />
              <button
                type="submit"
                disabled={sending}
                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
              >
                <Send className="w-3.5 h-3.5" /> Enviar Cliente
              </button>
              <button
                type="button"
                onClick={toggleRecording}
                disabled={sending}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                  recording
                    ? "bg-rose-600 text-white animate-pulse"
                    : "bg-slate-800 hover:bg-slate-700 text-white"
                }`}
                title="Gravar áudio no microfone e enviar para a IA ouvir"
              >
                {recording ? <Square className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                {recording ? "Parar" : "Áudio"}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadAudioBlob(f, f.name);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={sending}
                className="p-2 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-700"
                title="Enviar arquivo de áudio (.ogg, .mp3, .wav)"
              >
                <Upload className="w-3.5 h-3.5" />
              </button>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) uploadImageFile(f);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => imageInputRef.current?.click()}
                disabled={sending}
                className="px-3 py-2 rounded-xl bg-purple-100 hover:bg-purple-200 text-purple-900 text-xs font-bold flex items-center gap-1 cursor-pointer"
                title="Simular envio de foto (ex: pedido médico / guia do SUS) no WhatsApp"
              >
                <Camera className="w-3.5 h-3.5" /> Foto/Guia
              </button>
              <button
                type="button"
                onClick={handleSimulateLocation}
                disabled={sending}
                className="px-3 py-2 rounded-xl bg-blue-100 hover:bg-blue-200 text-blue-900 text-xs font-bold flex items-center gap-1 cursor-pointer"
                title="Simular envio de pino de localização GPS no WhatsApp"
              >
                <MapPin className="w-3.5 h-3.5" /> GPS
              </button>
              <button
                type="button"
                onClick={handleSimulateCall}
                disabled={sending}
                className="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold flex items-center gap-1"
                title="Simular ligação no WhatsApp"
              >
                <PhoneMissed className="w-3.5 h-3.5" /> Ligação
              </button>
            </form>

            {/* Resposta Manual do Dono */}
            {activeConvId && (
              <form onSubmit={handleManualReply} className="flex items-center gap-2 pt-2 border-t border-slate-200">
                <input
                  value={humanInput}
                  onChange={(e) => setHumanInput(e.target.value)}
                  placeholder="Responder como DONO/HUMANO (envia no WhatsApp e pausa a IA automaticamente)..."
                  className="flex-1 px-3 py-2 rounded-xl border border-blue-200 text-xs bg-white"
                />
                <button
                  type="submit"
                  disabled={sending}
                  className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <UserCheck className="w-3.5 h-3.5" /> Responder Humano
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
