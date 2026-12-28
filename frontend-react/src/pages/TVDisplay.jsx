import { useState, useEffect, useMemo, useRef } from "react";
import { useParams } from "react-router-dom";
import QRCode from "qrcode";
import {
  Clock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  ChevronLeft,
  ChevronRight,
  Stethoscope,
  Flame,
  Store,
  MapPin,
  Phone,
  ShieldCheck,
  Volume2,
  VolumeX,
  Gauge,
  Megaphone,
} from "lucide-react";
import { fetchCompanyBySlug } from "../services/api";
import { formatDisplayPrice } from "../components/CartDrawer";

const SPEED_OPTIONS = [
  { ms: 6000, label: "6s" },
  { ms: 9000, label: "9s" },
  { ms: 15000, label: "15s" },
];

function formatClock(now) {
  return now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function formatDateLong(now) {
  return now.toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
  });
}

export default function TVDisplay() {
  const { slug } = useParams();
  const [company, setCompany] = useState(null);
  const [error, setError] = useState("");
  const [qrUrl, setQrUrl] = useState("");
  const [now, setNow] = useState(() => new Date());
  const [slideIdx, setSlideIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [videoMuted, setVideoMuted] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [slideDurationMs, setSlideDurationMs] = useState(9000);
  const [controlsVisible, setControlsVisible] = useState(true);
  const idleTimerRef = useRef(null);

  // Relógio ao vivo
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(t);
  }, []);

  // Carrega dados da empresa e recarrega automaticamente a cada 2 minutos (sem pen-drive!)
  useEffect(() => {
    if (!slug) return;
    let active = true;
    const load = () => {
      fetchCompanyBySlug(slug)
        .then((data) => {
          if (!active) return;
          setCompany(data);
          setError("");
          document.title = `TV • ${data.name}`;
        })
        .catch((err) => {
          if (active) setError(err.message || "Empresa não encontrada.");
        });
    };
    load();
    const refresh = setInterval(load, 120000);
    return () => {
      active = false;
      clearInterval(refresh);
    };
  }, [slug]);

  // Gera QR Code apontando para a vitrine da loja/clínica
  useEffect(() => {
    if (!company?.slug) return;
    const publicLink = `${window.location.origin}/loja/${encodeURIComponent(company.slug)}`;
    QRCode.toDataURL(publicLink, { width: 220, margin: 1, errorCorrectionLevel: "M" })
      .then(setQrUrl)
      .catch(() => {});
  }, [company?.slug]);

  // Monta os slides automaticamente com base nos dados cadastrados
  const slides = useMemo(() => {
    if (!company) return [];
    const list = [];

    // 1. Boas-vindas / Institucional
    list.push({ type: "welcome" });

    // 2. Vídeo institucional (se houver vídeo direto .mp4/.webm)
    if (company.video_url && !company.video_url.includes("youtu")) {
      list.push({ type: "video", videoUrl: company.video_url });
    }

    // 3. Equipe / Especialistas (1 por slide em destaque cinematográfico)
    const activeTeam = (company.team_members || []).filter((m) => m && m.name && m.is_active !== false);
    for (const member of activeTeam) {
      list.push({ type: "team", member });
    }

    // 4. Promoções / Check-ups / Combos
    const activePromos = (company.promotions || []).filter((p) => p && p.title && p.is_active !== false);
    for (const promo of activePromos) {
      list.push({ type: "promo", promo });
    }

    // 5. Serviços / Especialidades / Cardápio (blocos de 6 itens, até 3 slides)
    const availServices = (company.services || []).filter((s) => s && s.title && s.is_available !== false);
    for (let i = 0; i < Math.min(availServices.length, 18); i += 6) {
      list.push({ type: "services", items: availServices.slice(i, i + 6), pageNum: Math.floor(i / 6) + 1 });
    }

    return list;
  }, [company]);

  // Avanço automático de slides (quando é vídeo, aguarda o vídeo terminar inteiro via onEnded!)
  const activeSlideType = slides[slideIdx]?.type || "welcome";
  useEffect(() => {
    if (paused || slides.length <= 1 || activeSlideType === "video") return;
    const timer = setInterval(() => {
      setSlideIdx((prev) => (prev + 1) % slides.length);
    }, slideDurationMs);
    return () => clearInterval(timer);
  }, [paused, slides.length, activeSlideType, slideDurationMs]);

  useEffect(() => {
    if (slideIdx >= slides.length && slides.length > 0) {
      setSlideIdx(0);
    }
  }, [slides.length, slideIdx]);

  // Sincroniza estado ao sair de Tela Cheia com ESC e oculta controles após 4s no Modo Cinema
  useEffect(() => {
    function onFsChange() {
      const fs = Boolean(document.fullscreenElement);
      setIsFullscreen(fs);
      setControlsVisible(true);
    }
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    if (!isFullscreen) {
      setControlsVisible(true);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      return;
    }
    const scheduleHide = () => {
      setControlsVisible(true);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
      idleTimerRef.current = setTimeout(() => setControlsVisible(false), 4000);
    };
    scheduleHide();
    window.addEventListener("mousemove", scheduleHide);
    window.addEventListener("touchstart", scheduleHide);
    return () => {
      window.removeEventListener("mousemove", scheduleHide);
      window.removeEventListener("touchstart", scheduleHide);
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current);
    };
  }, [isFullscreen]);

  function cycleSpeed() {
    const idx = SPEED_OPTIONS.findIndex((o) => o.ms === slideDurationMs);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    setSlideDurationMs(next.ms);
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  }

  // Monta os avisos da faixa rolante do rodapé (antes de qualquer return condicional — Rules of Hooks!)
  const tickerItems = useMemo(() => {
    if (!company) return [];
    const workshop = company.business_type === "workshop";
    const clinic = company.business_type === "clinic" || workshop || company.business_type === "salon";
    const customRaw = (company.tv_ticker_text || "").trim();
    if (customRaw) {
      return customRaw
        .split(/[•|\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    }
    const auto = [];
    if (company.hours) auto.push(`🕒 Horário: ${company.hours}`);
    if (company.phone) auto.push(`💬 WhatsApp IA 24h: ${company.phone}`);
    if (workshop && company.insurance_plans) auto.push(`🔧 Atendemos: ${company.insurance_plans}`);
    else if (clinic && company.insurance_plans) auto.push(`🩺 Convênios & Planos: ${company.insurance_plans}`);
    if (company.address) auto.push(`📍 ${company.address}`);
    auto.push(
      workshop
        ? "📱 Aponte a câmera para o QR Code abaixo e agende sua revisão sem fila!"
        : clinic
        ? "📱 Aponte a câmera para o QR Code abaixo e agende consultas ou exames pelo celular!"
        : "📱 Aponte a câmera para o QR Code abaixo e faça seu pedido direto pelo celular!"
    );
    return auto;
  }, [company]);

  if (error) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-8 text-center">
        <div className="max-w-md space-y-3">
          <p className="text-xl font-extrabold text-rose-400">Não foi possível abrir o Modo TV</p>
          <p className="text-sm text-slate-400">{error}</p>
        </div>
      </div>
    );
  }

  if (!company) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center text-lg font-bold">
        Carregando painel TV...
      </div>
    );
  }

  const isWorkshop = company.business_type === "workshop";
  const isClinic = company.business_type === "clinic" || isWorkshop || company.business_type === "salon";
  const currentSlide = slides[slideIdx] || { type: "welcome" };
  const isOpenNow =
    company.effective_is_open !== undefined ? Boolean(company.effective_is_open) : company.is_open !== false;
  const activeSpeedLabel = SPEED_OPTIONS.find((o) => o.ms === slideDurationMs)?.label || "9s";

  return (
    <div
      className={`h-screen w-screen overflow-hidden bg-slate-950 text-white flex flex-col justify-between select-none relative ${
        isFullscreen && !controlsVisible ? "cursor-none" : ""
      }`}
    >
      {/* Fundo com brilho suave */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_rgba(16,185,129,0.16),_transparent_55%),radial-gradient(ellipse_at_bottom_left,_rgba(59,130,246,0.14),_transparent_55%)]" />

      {/* Cabeçalho da TV */}
      <header className="relative z-10 px-6 md:px-10 py-4 border-b border-slate-800/80 bg-slate-900/70 backdrop-blur-md flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center shadow-lg overflow-hidden shrink-0">
            {company.logo_url ? (
              <img src={company.logo_url} alt={company.name} className="w-full h-full object-cover" />
            ) : isClinic ? (
              <Stethoscope className="w-7 h-7" />
            ) : (
              <Store className="w-7 h-7" />
            )}
          </div>
          <div className="min-w-0">
            <h1 className="text-2xl md:text-3xl font-black tracking-tight truncate">{company.name}</h1>
            <p className="text-xs md:text-sm text-emerald-300 font-semibold truncate">
              {company.tagline || (isClinic ? "Cuidando da sua saúde com carinho" : "Atendimento digital 24h")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-right hidden sm:block">
            <p className="text-2xl md:text-3xl font-black tabular-nums leading-none">{formatClock(now)}</p>
            <p className="text-xs text-slate-400 capitalize mt-0.5">{formatDateLong(now)}</p>
          </div>

          {/* Controles discretos para o dono/recepção (ocultam sozinhos no Modo Cinema!) */}
          <div
            className={`flex items-center gap-1.5 bg-slate-800/85 p-1.5 rounded-xl border border-slate-700/80 transition-opacity duration-500 ${
              isFullscreen && !controlsVisible ? "opacity-0 pointer-events-none" : "opacity-100"
            }`}
          >
            <button
              type="button"
              onClick={() => setSlideIdx((prev) => (prev - 1 + slides.length) % slides.length)}
              className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-300 cursor-pointer"
              title="Slide anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-300 cursor-pointer"
              title={paused ? "Retomar rotação" : "Pausar slide"}
            >
              {paused ? <Play className="w-4 h-4 text-emerald-400" /> : <Pause className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => setSlideIdx((prev) => (prev + 1) % slides.length)}
              className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-300 cursor-pointer"
              title="Próximo slide"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={cycleSpeed}
              className="px-2 py-1 rounded-lg hover:bg-slate-700 text-slate-200 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
              title="Alterar velocidade dos slides (6s / 9s / 15s)"
            >
              <Gauge className="w-3.5 h-3.5 text-cyan-400" /> {activeSpeedLabel}
            </button>
            <button
              type="button"
              onClick={() => setVideoMuted((m) => !m)}
              className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-300 cursor-pointer"
              title={videoMuted ? "Ativar som dos vídeos" : "Deixar TV muda"}
            >
              {videoMuted ? <VolumeX className="w-4 h-4 text-slate-400" /> : <Volume2 className="w-4 h-4 text-emerald-400" />}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-500/40 text-emerald-300 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              title="Modo Cinema (Tela Cheia Real)"
            >
              {isFullscreen ? (
                <>
                  <Minimize2 className="w-3.5 h-3.5" /> <span className="hidden md:inline">Sair</span>
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" /> <span className="hidden md:inline">Cinema</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Conteúdo Central do Slide */}
      <main className="relative z-10 flex-1 px-6 md:px-12 py-6 flex items-center justify-center overflow-hidden">
        {currentSlide.type === "welcome" && (
          <div className="w-full max-w-6xl grid md:grid-cols-12 gap-8 items-center">
            <div className={`${company.banner_url ? "md:col-span-7" : "md:col-span-12 text-center"} space-y-5`}>
              <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-sm font-bold">
                <span className={`w-2.5 h-2.5 rounded-full ${isOpenNow ? "bg-emerald-400 animate-pulse" : "bg-rose-400"}`} />
                {isOpenNow ? "Atendimento Aberto Agora" : "Horário de Atendimento"}
              </span>
              <h2 className="text-4xl md:text-6xl font-black tracking-tight leading-tight">
                Bem-vindo à <span className="text-emerald-400">{company.name}</span>
              </h2>
              {company.tagline && (
                <p className="text-lg md:text-2xl text-slate-300 leading-relaxed">{company.tagline}</p>
              )}
              <div className={`flex flex-wrap gap-3 pt-2 ${company.banner_url ? "" : "justify-center"}`}>
                {company.hours && (
                  <span className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-slate-900 border border-slate-800 text-sm md:text-base font-semibold text-slate-200">
                    <Clock className="w-4 h-4 text-emerald-400" /> {company.hours}
                  </span>
                )}
                {company.phone && (
                  <span className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-slate-900 border border-slate-800 text-sm md:text-base font-semibold text-slate-200">
                    <Phone className="w-4 h-4 text-sky-400" /> {company.phone}
                  </span>
                )}
                {company.address && (
                  <span className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-slate-900 border border-slate-800 text-sm md:text-base font-semibold text-slate-200">
                    <MapPin className="w-4 h-4 text-amber-400" /> {company.address}
                  </span>
                )}
              </div>
              {isClinic && company.insurance_plans && (
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-200 text-sm md:text-base font-bold">
                  <ShieldCheck className="w-5 h-5 text-cyan-300" />{" "}
                  {isWorkshop ? `Atendemos: ${company.insurance_plans}` : `Convênios & Planos: ${company.insurance_plans}`}
                </div>
              )}
            </div>
            {company.banner_url && (
              <div className="md:col-span-5">
                <img
                  src={company.banner_url}
                  alt={company.name}
                  className="w-full max-h-[55vh] object-cover rounded-3xl border border-slate-700/80 shadow-2xl"
                />
              </div>
            )}
          </div>
        )}

        {currentSlide.type === "video" && (
          <div className="w-full max-w-5xl aspect-video max-h-[68vh] rounded-3xl overflow-hidden border border-slate-700 shadow-2xl bg-black flex items-center justify-center">
            <video
              key={currentSlide.videoUrl}
              src={currentSlide.videoUrl}
              autoPlay
              muted={videoMuted}
              playsInline
              onEnded={() => {
                if (!paused && slides.length > 1) {
                  setSlideIdx((prev) => (prev + 1) % slides.length);
                }
              }}
              onError={() => {
                if (!paused && slides.length > 1) {
                  setSlideIdx((prev) => (prev + 1) % slides.length);
                }
              }}
              className="w-full h-full object-contain"
            />
          </div>
        )}

        {currentSlide.type === "team" && (
          <div className="w-full max-w-5xl bg-slate-900/90 border border-slate-800 rounded-3xl p-8 md:p-12 shadow-2xl grid md:grid-cols-12 gap-8 items-center">
            <div className="md:col-span-4 flex justify-center">
              {currentSlide.member.photo_url ? (
                <img
                  src={currentSlide.member.photo_url}
                  alt={currentSlide.member.name}
                  className="w-52 h-52 md:w-64 md:h-64 rounded-3xl object-cover border-4 border-emerald-500/40 shadow-2xl"
                />
              ) : (
                <div className="w-52 h-52 md:w-64 md:h-64 rounded-3xl bg-gradient-to-br from-emerald-500 to-cyan-600 text-slate-950 font-black text-6xl flex items-center justify-center shadow-2xl">
                  {String(currentSlide.member.name || "DR")
                    .split(" ")
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((p) => p[0].toUpperCase())
                    .join("")}
                </div>
              )}
            </div>
            <div className="md:col-span-8 space-y-4">
              <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-xs md:text-sm font-extrabold uppercase tracking-wider">
                <Stethoscope className="w-4 h-4" /> Nossa Equipe Especializada
              </span>
              <div>
                <h2 className="text-3xl md:text-5xl font-black text-white leading-tight">
                  {currentSlide.member.name}
                </h2>
                {currentSlide.member.specialty && (
                  <p className="text-xl md:text-2xl font-bold text-emerald-400 mt-1">
                    {currentSlide.member.specialty}
                  </p>
                )}
                {currentSlide.member.registration && (
                  <p className="text-sm text-slate-400 font-semibold mt-1">{currentSlide.member.registration}</p>
                )}
              </div>
              {currentSlide.member.bio && (
                <p className="text-base md:text-xl text-slate-200 leading-relaxed">{currentSlide.member.bio}</p>
              )}
              {currentSlide.member.schedule_note && (
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-2xl bg-slate-800 border border-slate-700 text-emerald-300 text-sm md:text-base font-bold">
                  <Clock className="w-4 h-4" /> Atendimento: {currentSlide.member.schedule_note}
                </div>
              )}
            </div>
          </div>
        )}

        {currentSlide.type === "promo" && (
          <div className="w-full max-w-5xl bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/60 border-2 border-emerald-500/40 rounded-3xl p-8 md:p-12 shadow-2xl grid md:grid-cols-12 gap-8 items-center">
            <div className={`${currentSlide.promo.image_url ? "md:col-span-7" : "md:col-span-12 text-center"} space-y-4`}>
              <span className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-orange-500 text-slate-950 text-xs md:text-sm font-black uppercase tracking-wider">
                <Flame className="w-4 h-4" /> {currentSlide.promo.badge || "Destaque Especial"}
              </span>
              <h2 className="text-3xl md:text-5xl font-black text-white leading-tight">
                {currentSlide.promo.title}
              </h2>
              {currentSlide.promo.description && (
                <p className="text-lg md:text-2xl text-slate-300 leading-relaxed">
                  {currentSlide.promo.description}
                </p>
              )}
              <div className={`flex items-baseline gap-4 pt-2 ${currentSlide.promo.image_url ? "" : "justify-center"}`}>
                {currentSlide.promo.original_price && (
                  <span className="text-xl md:text-2xl text-slate-500 line-through font-bold">
                    {formatDisplayPrice(currentSlide.promo.original_price)}
                  </span>
                )}
                {currentSlide.promo.price && (
                  <span className="text-4xl md:text-6xl font-black text-emerald-400">
                    {formatDisplayPrice(currentSlide.promo.price)}
                  </span>
                )}
              </div>
            </div>
            {currentSlide.promo.image_url && (
              <div className="md:col-span-5">
                <img
                  src={currentSlide.promo.image_url}
                  alt={currentSlide.promo.title}
                  className="w-full max-h-[50vh] object-cover rounded-2xl border border-slate-700 shadow-xl"
                />
              </div>
            )}
          </div>
        )}

        {currentSlide.type === "services" && (
          <div className="w-full max-w-6xl space-y-6">
            <div className="flex items-center justify-between">
              <h2 className="text-2xl md:text-4xl font-black text-white">
                {company.section_title || (isClinic ? "Especialidades & Exames" : "Nosso Cardápio")}
              </h2>
              <span className="text-xs md:text-sm font-bold text-emerald-400 uppercase tracking-wider">
                Consulte ou agende pelo QR Code abaixo
              </span>
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {currentSlide.items.map((srv) => (
                <div
                  key={srv.id}
                  className="p-5 rounded-2xl bg-slate-900/90 border border-slate-800 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-lg md:text-xl font-extrabold text-white leading-snug">{srv.title}</h3>
                      {srv.price && (
                        <span className="shrink-0 px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs md:text-sm font-black">
                          {formatDisplayPrice(srv.price)}
                        </span>
                      )}
                    </div>
                    {srv.description && (
                      <p className="text-xs md:text-sm text-slate-400 mt-1.5 line-clamp-2">{srv.description}</p>
                    )}
                  </div>
                  {srv.category && (
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      {srv.category}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Faixa de Avisos Rolante (Ticker estilo TV de Hospital / Concessionária) */}
      {tickerItems.length > 0 && (
        <div className="relative z-10 border-t border-emerald-500/30 bg-slate-950/95 flex items-center overflow-hidden h-10 shrink-0">
          <div className="shrink-0 z-10 h-full px-4 bg-emerald-500 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center gap-1.5 shadow-lg">
            <Megaphone className="w-3.5 h-3.5" /> Avisos
          </div>
          <div className="flex-1 overflow-hidden">
            <div className="tv-marquee-track items-center text-sm font-bold text-slate-100">
              {[0, 1].map((dup) => (
                <div key={dup} className="inline-flex items-center">
                  {tickerItems.map((item, idx) => (
                    <span key={`${dup}-${idx}`} className="inline-flex items-center whitespace-nowrap px-6">
                      <span>{item}</span>
                      <span className="ml-12 text-emerald-400">✦</span>
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Rodapé da TV com QR Code Interativo */}
      <footer className="relative z-10 px-6 md:px-10 py-3.5 border-t border-slate-800/80 bg-slate-900/85 backdrop-blur-md flex items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5">
            {slides.map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setSlideIdx(i)}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  i === slideIdx ? "w-8 bg-emerald-400" : "w-2 bg-slate-700 hover:bg-slate-600"
                }`}
                aria-label={`Slide ${i + 1}`}
              />
            ))}
          </div>
          <p className="text-xs text-slate-400">
            Atualização automática em nuvem •{" "}
            <span className="text-emerald-400 font-bold">Tecnologia CiberCosmos IA</span>
          </p>
        </div>

        {qrUrl && (
          <div className="flex items-center gap-3.5 bg-slate-950/90 border border-emerald-500/40 rounded-2xl px-4 py-2 shadow-lg">
            <div className="text-right">
              <p className="text-xs md:text-sm font-black text-emerald-300 leading-tight">
                {isWorkshop
                  ? "📱 Agende sua Revisão pelo Celular ou WhatsApp"
                  : isClinic
                  ? "📱 Agende pelo Celular ou WhatsApp"
                  : "📱 Veja o Cardápio & Peça pelo Celular"}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Aponte a câmera para o QR Code</p>
            </div>
            <img src={qrUrl} alt="QR Code" className="w-16 h-16 md:w-20 md:h-20 rounded-lg bg-white p-1 shrink-0" />
          </div>
        )}
      </footer>
    </div>
  );
}
