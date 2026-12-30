import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import TrialOnboardingWizard from "../components/TrialOnboardingWizard";
import {
  ArrowRight,
  Bot,
  Calculator,
  Check,
  CheckCircle2,
  EyeOff,
  Lock,
  MapPin,
  MessageCircle,
  Mic,
  Play,
  Printer,
  QrCode,
  Scissors,
  Server,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Stethoscope,
  Store,
  TrendingUp,
  Tv,
  UtensilsCrossed,
  Wrench,
  Zap,
} from "lucide-react";

const SEGMENTS = [
  {
    icon: UtensilsCrossed,
    badge: "Mais popular",
    color: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    title: "Bares, Restaurantes & Delivery",
    desc: "Espetarias, pizzarias, hamburguerias e marmitarias com cardápio digital, taxa por bairro e comanda térmica com QR Code GPS.",
  },
  {
    icon: Stethoscope,
    badge: "Agenda + Guia IA",
    color: "bg-sky-500/15 text-sky-400 border-sky-500/30",
    title: "Clínicas, Consultórios & Laboratórios",
    desc: "Site profissional, agenda por especialista, IA que lê foto de guia do SUS / pedido médico e Modo TV na sala de espera sem pen-drive!",
  },
  {
    icon: Wrench,
    badge: "Mãos livres no pátio",
    color: "bg-orange-500/15 text-orange-400 border-orange-500/30",
    title: "Oficinas Mecânicas & Auto Centers",
    desc: "Agendamento de revisões e serviços, IA que analisa foto da luz do painel e aviso automático no WhatsApp quando o carro fica pronto!",
  },
  {
    icon: ShoppingBag,
    badge: "Catálogo & Serviços",
    color: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    title: "Salões, Pet Shops, Lojas & Comércio",
    desc: "Vitrine digital com 4 modelos de layout, Placa QR Code pronta pra imprimir e atendente IA 24h no WhatsApp por texto, áudio e foto.",
  },
];
import { API_BASE_URL } from "../services/api";
import SalesChatWidget from "../components/SalesChatWidget";
import WelcomeSplashModal from "../components/WelcomeSplashModal";
import InstallAppButton from "../components/InstallAppButton";

const MONTHLY_PRICE = 100;

const IFOOD_RATES = [
  { rate: 12, label: "12% — Básico (entrega própria)" },
  { rate: 15, label: "15% — Básico + taxa online" },
  { rate: 23, label: "23% — Entrega iFood" },
  { rate: 27, label: "27% — Entrega + taxa online" },
];

const FEATURES = [
  {
    icon: Mic,
    color: "bg-emerald-500/15 text-emerald-400 border-emerald-500/30",
    title: "IA no WhatsApp que Lê Texto e Ouve Áudio",
    desc: "Seu cliente pode mandar áudio falando o pedido normalmente. A IA entende, tira dúvidas do cardápio, soma taxa por bairro e fecha o pedido em segundos — 24h por dia.",
  },
  {
    icon: Printer,
    color: "bg-amber-500/15 text-amber-400 border-amber-500/30",
    title: "Comanda Térmica + QR Code GPS pro Motoboy",
    desc: "Pedido confirmado imprime na hora no balcão com letra grande em negrito e um QR Code de rota no rodapé. O motoboy aponta a câmera e o Google Maps já traça o caminho.",
  },
  {
    icon: QrCode,
    color: "bg-sky-500/15 text-sky-400 border-sky-500/30",
    title: "Conecta por QR Code Sem Perder Seu Celular",
    desc: "Continue usando o WhatsApp da loja normalmente no celular. Se você responder um cliente manualmente, a IA pausa sozinha e devolve o controle pra você.",
  },
  {
    icon: Sparkles,
    color: "bg-violet-500/15 text-violet-400 border-violet-500/30",
    title: "Vendedora Inteligente (Aumenta o Ticket Médio)",
    desc: "Recomenda seus itens mais vendidos, destaca a promoção/combo da semana e pergunta com educação se o cliente deseja uma bebida antes de fechar o pedido.",
  },
  {
    icon: Store,
    color: "bg-cyan-500/15 text-cyan-400 border-cyan-500/30",
    title: "4 Modelos de Layout + Placa QR Code p/ Imprimir",
    desc: "Troque o visual da página em 1 clique sem perder nenhum dado (Clássico, Capa Impacto, Editorial ou Rápido) e imprima sua Placa QR Code de balcão na hora.",
  },
  {
    icon: ShieldCheck,
    color: "bg-rose-500/15 text-rose-400 border-rose-500/30",
    title: "IA que Enxerga Fotos + Modo TV na Sala de Espera",
    desc: "Lê foto de guia médica, pedido de exame ou luz acesa no painel do carro — e ainda transforma qualquer TV da recepção ou salão em painel digital atualizado em nuvem!",
  },
];

function formatMoney(value) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function Landing() {
  const [monthlySales, setMonthlySales] = useState(15000);
  const [commissionRate, setCommissionRate] = useState(12);
  const [demoSlug, setDemoSlug] = useState("espetos e compainha");
  const [clinicDemoSlug, setClinicDemoSlug] = useState("");
  const [workshopDemoSlug, setWorkshopDemoSlug] = useState("");
  const [splashOpen, setSplashOpen] = useState(() => {
    try {
      return !sessionStorage.getItem("cibercosmos_intro_seen");
    } catch {
      return true;
    }
  });

  function closeSplash() {
    setSplashOpen(false);
    try {
      sessionStorage.setItem("cibercosmos_intro_seen", "1");
    } catch {
      // ignore storage errors
    }
  }

  const [leadForm, setLeadForm] = useState({
    name: "",
    business_name: "",
    whatsapp: "",
    city: "",
    segment: "Bares, Espetarias & Restaurantes",
    email: "",
    password: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [preparingTrial, setPreparingTrial] = useState(false);
  const [trialSession, setTrialSession] = useState(null);
  const [trialOwnerName, setTrialOwnerName] = useState("");
  const [leadFeedback, setLeadFeedback] = useState({ type: "", text: "" });

  useEffect(() => {
    fetch(`${API_BASE_URL}/companies/`)
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => {
        if (Array.isArray(list) && list.length > 0) {
          const deliveryCo =
            list.find((c) => c.business_type === "delivery") ||
            list.find((c) => c.business_type !== "clinic" && c.business_type !== "workshop") ||
            list[0];
          const clinicCo = list.find((c) => c.business_type === "clinic");
          const workshopCo = list.find((c) => c.business_type === "workshop");
          if (deliveryCo?.slug) setDemoSlug(deliveryCo.slug);
          if (clinicCo?.slug) setClinicDemoSlug(clinicCo.slug);
          if (workshopCo?.slug) setWorkshopDemoSlug(workshopCo.slug);
        }
      })
      .catch(() => {});
  }, []);

  const marketplaceCost = monthlySales * (commissionRate / 100);
  const monthlySavings = Math.max(0, marketplaceCost - MONTHLY_PRICE);
  const yearlySavings = monthlySavings * 12;

  async function handleLeadSubmit(e) {
    e.preventDefault();
    setLeadFeedback({ type: "", text: "" });
    if (
      (leadForm.name || "").trim().length < 2 ||
      (leadForm.business_name || "").trim().length < 2 ||
      (leadForm.whatsapp || "").trim().length < 8
    ) {
      setLeadFeedback({
        type: "error",
        text: "Preencha seu nome, nome da empresa e WhatsApp com DDD.",
      });
      return;
    }
    const emailClean = (leadForm.email || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailClean)) {
      setLeadFeedback({
        type: "error",
        text: "Informe um e-mail válido (ex: seunome@gmail.com) — ele será seu login e contato oficial.",
      });
      return;
    }
    if ((leadForm.password || "").trim().length < 6) {
      setLeadFeedback({
        type: "error",
        text: "Crie uma senha com pelo menos 6 caracteres para acessar seu painel.",
      });
      return;
    }

    setSubmitting(true);
    setPreparingTrial(true);
    try {
      const res = await fetch(`${API_BASE_URL}/leads/start-trial`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(leadForm),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLeadFeedback({
          type: "error",
          text: data.detail || "Verifique os campos e tente novamente.",
        });
      } else {
        setTrialOwnerName(leadForm.name.trim());
        setTrialSession(data);
        setLeadFeedback({
          type: "ok",
          text: `✅ Seu site de 15 dias grátis da ${data.company_name} foi preparado pela Ayla!`,
        });
        setLeadForm({
          name: "",
          business_name: "",
          whatsapp: "",
          city: "",
          segment: "Bares, Espetarias & Restaurantes",
          email: "",
          password: "",
        });
      }
    } catch {
      setLeadFeedback({
        type: "error",
        text: "Erro de conexão. Tente novamente em instantes.",
      });
    } finally {
      setSubmitting(false);
      setPreparingTrial(false);
    }
  }

  const demoPath = `/loja/${encodeURIComponent(demoSlug)}`;
  const clinicDemoPath = clinicDemoSlug ? `/loja/${encodeURIComponent(clinicDemoSlug)}` : "";
  const workshopDemoPath = workshopDemoSlug ? `/loja/${encodeURIComponent(workshopDemoSlug)}` : "";
  const clinicTvPath = clinicDemoSlug ? `/tv/${encodeURIComponent(clinicDemoSlug)}` : "";

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-950 text-slate-100 selection:bg-emerald-500/30 selection:text-emerald-200">
      {/* Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <a href="#topo" className="flex items-center gap-2 sm:gap-2.5 group min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-600 flex items-center justify-center shadow-lg shadow-emerald-500/25 shrink-0">
              <svg viewBox="0 0 24 24" className="w-5 h-5 text-slate-950" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
                <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
                <ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(-24 12 12)" />
                <circle cx="19.2" cy="8.8" r="1.4" fill="currentColor" stroke="none" />
              </svg>
            </div>
            <div className="min-w-0">
              <span className="font-black text-sm sm:text-base tracking-tight text-white block leading-none truncate">
                CiberCosmos IA
              </span>
              <span className="hidden sm:block text-[10px] font-semibold uppercase tracking-widest text-emerald-400">
                Site & IA no WhatsApp para Comércios
              </span>
            </div>
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-300">
            <Link to="/lojas" className="text-emerald-300 hover:text-emerald-200 font-bold transition inline-flex items-center gap-1.5">
              <Store className="w-4 h-4" /> Lojas
            </Link>
            <a href="#calculadora" className="hover:text-white transition">
              Economia
            </a>
            <a href="#recursos" className="hover:text-white transition">
              Recursos
            </a>
            <a href="#segmentos" className="hover:text-white transition">
              Segmentos
            </a>
            <a href="#seguranca" className="hover:text-white transition">
              Segurança
            </a>
            <a href="#plano" className="hover:text-white transition">
              Plano
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <InstallAppButton
              appName="CiberCosmos IA"
              className="border border-emerald-500/40 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300"
            />
            <Link
              to="/admin"
              className="px-2.5 sm:px-3.5 py-2 rounded-xl border border-slate-700 hover:border-slate-500 text-xs sm:text-sm font-semibold text-slate-200 hover:text-white transition whitespace-nowrap"
            >
              <span className="sm:hidden">Entrar</span>
              <span className="hidden sm:inline">Área do Cliente</span>
            </Link>
            <a
              href="#teste-gratis"
              className="px-3 sm:px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs sm:text-sm font-extrabold shadow-lg shadow-emerald-500/20 transition whitespace-nowrap"
            >
              15 Dias Grátis
            </a>
          </div>
        </div>
      </header>

      {/* Hero com Ayla IA Ao Vivo Direto na Tela do Site */}
      <section id="topo" className="relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(16,185,129,0.16),_transparent_60%)] pointer-events-none" />
        <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-14 md:pt-16 md:pb-20 relative">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Coluna Esquerda: Proposta de Valor & Modelos Ao Vivo */}
            <div className="lg:col-span-7 text-center lg:text-left space-y-5">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
                <Zap className="w-3.5 h-3.5" />
                0% de comissão por pedido • R$ 100,00 fixos/mês • 15 dias grátis
              </div>

              <h1 className="text-3xl sm:text-5xl md:text-[50px] font-black tracking-tight text-white leading-[1.08]">
                Pare de pagar comissão por pedido. Coloque uma{" "}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-emerald-400 to-teal-300">
                  IA atendendo seu WhatsApp 24h
                </span>
                .
              </h1>

              <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl mx-auto lg:mx-0">
                A <strong className="text-white">CiberCosmos IA</strong> entrega o{" "}
                <strong className="text-white">Site Próprio + Atendente IA no WhatsApp</strong> para{" "}
                <strong className="text-white">bares, deliveries, clínicas, oficinas e comércios</strong> — lê
                texto, <strong className="text-white">ouve áudio</strong>, analisa fotos, imprime comandas com{" "}
                <strong className="text-white">QR Code GPS</strong> e oferece <strong className="text-white">Modo TV</strong>.
              </p>

              <div className="pt-1 space-y-4">
                <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3">
                  <a
                    href="#teste-gratis"
                    className="px-6 py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm sm:text-base shadow-xl shadow-emerald-500/25 transition flex items-center gap-2"
                  >
                    Quero Testar 15 Dias Grátis <ArrowRight className="w-4 h-4" />
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      window.dispatchEvent(
                        new CustomEvent("cibercosmos:open-ayla", {
                          detail: { mode: "stage" },
                        })
                      )
                    }
                    className="px-5 py-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-emerald-500/50 text-white font-bold text-sm sm:text-base shadow-lg transition flex items-center gap-2 cursor-pointer"
                  >
                    <Mic className="w-4 h-4 text-emerald-400" /> Conversar com a Ayla
                  </button>
                </div>

                {/* Caixinha de Demonstrações ao Vivo (3 Frentes + Modo TV) */}
                <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-900/80 border border-slate-800/90 shadow-xl space-y-2.5">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    ✨ Teste nossos modelos reais ao vivo agora:
                  </p>
                  <div className="flex flex-wrap items-center justify-center lg:justify-start gap-2.5">
                    <Link
                      to="/lojas"
                      className="px-4 py-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/60 text-emerald-200 font-extrabold text-xs sm:text-sm transition flex items-center gap-2"
                    >
                      <Store className="w-4 h-4 text-emerald-300" /> Explorar Lojas Cadastradas
                    </Link>
                    <Link
                      to={demoPath}
                      target="_blank"
                      className="px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-emerald-500/40 text-white font-bold text-xs sm:text-sm transition flex items-center gap-2"
                    >
                      <Store className="w-4 h-4 text-emerald-400" /> Delivery Modelo
                    </Link>
                    {clinicDemoPath && (
                      <Link
                        to={clinicDemoPath}
                        target="_blank"
                        className="px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-cyan-500/50 text-white font-bold text-xs sm:text-sm transition flex items-center gap-2"
                      >
                        <Stethoscope className="w-4 h-4 text-cyan-400" /> Clínica Modelo
                      </Link>
                    )}
                    {workshopDemoPath && (
                      <Link
                        to={workshopDemoPath}
                        target="_blank"
                        className="px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-amber-500/50 text-white font-bold text-xs sm:text-sm transition flex items-center gap-2"
                      >
                        <Wrench className="w-4 h-4 text-amber-400" /> Mecânica Modelo
                      </Link>
                    )}
                  </div>
                  {clinicTvPath && (
                    <div className="pt-0.5">
                      <Link
                        to={clinicTvPath}
                        target="_blank"
                        className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400 hover:text-emerald-300 transition"
                      >
                        <Tv className="w-3.5 h-3.5" /> Ver também: Modo TV Sala de Espera ao Vivo (sem pen-drive!)
                      </Link>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 pt-2 text-xs sm:text-sm text-slate-400 font-medium">
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Entregamos pronto
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Sem fidelidade
                </span>
                <span className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" /> Privacidade total
                </span>
              </div>
            </div>

            {/* Coluna Direita: AYLA AO VIVO SOLTA NA TELA DO SITE (Estilo Holograma!) */}
            <div className="lg:col-span-5 flex flex-col items-center">
              <div
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent("cibercosmos:open-ayla", {
                      detail: { mode: "stage" },
                    })
                  )
                }
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    window.dispatchEvent(
                      new CustomEvent("cibercosmos:open-ayla", {
                        detail: { mode: "stage" },
                      })
                    );
                  }
                }}
                title="Clique para conversar ao vivo na tela com a Ayla"
                className="group relative w-full max-w-[360px] flex flex-col items-center cursor-pointer select-none"
              >
                {/* Badge superior holográfica */}
                <div className="z-10 mb-1 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900/90 border border-emerald-500/40 text-emerald-300 text-[11px] font-extrabold uppercase tracking-wider shadow-lg">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  Ayla • IA Ao Vivo na Tela
                </div>

                {/* Vídeo CORPO INTEIRO 100% TRANSPARENTE solto na tela (estilo Blade Runner / CiberCosmos!) */}
                <div className="relative w-[225px] h-[475px] sm:w-[255px] sm:h-[535px] flex items-center justify-center ayla-hologram-enter">
                  <div className="pointer-events-none absolute inset-x-4 inset-y-12 rounded-full bg-cyan-500/20 blur-3xl group-hover:bg-cyan-400/35 transition duration-500" />
                  <video
                    preload="auto"
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="w-full h-full object-contain drop-shadow-[0_16px_34px_rgba(6,182,212,0.32)] group-hover:scale-[1.02] transition-transform duration-300"
                  >
                    <source src="/media/ayla-fullbody-idle.webm?v=2" type="video/webm" />
                    <source src="/media/ayla-fullbody-idle.mp4?v=2" type="video/mp4" />
                  </video>
                  {/* Disco de projeção holográfica sob as botas */}
                  <div className="pointer-events-none absolute bottom-0 left-1/2 -translate-x-1/2 w-40 h-3 rounded-full bg-cyan-400/40 blur-[3px]" />
                  <div className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 w-48 h-[2px] rounded-full bg-gradient-to-r from-transparent via-cyan-300/90 to-transparent" />
                </div>

                {/* Painel flutuante interativo na base da Ayla */}
                <div className="-mt-2 relative z-10 w-full rounded-2xl bg-slate-900/90 backdrop-blur-md border border-emerald-500/35 p-3.5 shadow-2xl shadow-emerald-950/60 space-y-2.5 text-center">
                  <p className="text-xs sm:text-[13px] text-slate-200 leading-snug">
                    <strong className="text-emerald-300">Olá! Sou a Ayla.</strong>{" "}
                    Clique abaixo e converse comigo por voz aqui na tela!
                  </p>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        window.dispatchEvent(
                          new CustomEvent("cibercosmos:open-ayla", {
                            detail: { mode: "stage", startMic: false },
                          })
                        );
                      }}
                      className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm shadow-lg shadow-emerald-500/25 transition flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Mic className="w-4 h-4" /> Falar Ao Vivo
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSplashOpen(true);
                      }}
                      className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white font-bold text-xs sm:text-sm transition flex items-center gap-1.5 cursor-pointer"
                      title="Assistir apresentação em vídeo (37s)"
                    >
                      <Play className="w-3.5 h-3.5 text-emerald-400 fill-emerald-400" /> Vídeo 37s
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Calculadora Interativa de Economia */}
      <section id="calculadora" className="py-16 border-t border-slate-800/80 bg-slate-900/40">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400 mb-2">
              <Calculator className="w-4 h-4" /> Simulador Real de Economia
            </span>
            <h2 className="text-2xl sm:text-4xl font-black text-white">
              Veja quanto você deixa na mesa todos os meses
            </h2>
            <p className="text-sm sm:text-base text-slate-400 mt-2">
              Mesmo no plano básico de 12%, a comissão cresce toda vez que você vende mais. Na CiberCosmos IA,
              você paga sempre o mesmo valor fixo.
            </p>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl space-y-8">
            <div className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <label htmlFor="sales-range" className="text-sm font-bold text-slate-300">
                  Quanto seu delivery fatura por mês?
                </label>
                <span className="text-2xl sm:text-3xl font-black text-emerald-400">
                  {formatMoney(monthlySales)}
                </span>
              </div>
              <input
                id="sales-range"
                type="range"
                min={3000}
                max={60000}
                step={1000}
                value={monthlySales}
                onChange={(e) => setMonthlySales(Number(e.target.value))}
                className="w-full accent-emerald-500 h-2 bg-slate-800 rounded-lg cursor-pointer"
              />
              <div className="flex justify-between text-[11px] text-slate-500 font-semibold">
                <span>R$ 3.000/mês</span>
                <span>R$ 30.000/mês</span>
                <span>R$ 60.000/mês</span>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Taxa atual do seu aplicativo de delivery:
              </p>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                {IFOOD_RATES.map((item) => (
                  <button
                    key={item.rate}
                    type="button"
                    onClick={() => setCommissionRate(item.rate)}
                    className={`px-3 py-2.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      commissionRate === item.rate
                        ? "bg-emerald-500/15 border-emerald-500 text-emerald-300"
                        : "bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-600"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-2xl bg-rose-950/30 border border-rose-500/30 p-5">
                <p className="text-xs font-bold uppercase text-rose-300">Comissão no App ({commissionRate}%)</p>
                <p className="text-2xl sm:text-3xl font-black text-rose-400 mt-1">
                  {formatMoney(marketplaceCost)}
                  <span className="text-xs font-semibold text-rose-300/80"> /mês</span>
                </p>
                <p className="text-xs text-rose-200/70 mt-1">Fora mensalidade e taxas extras do app</p>
              </div>

              <div className="rounded-2xl bg-slate-950 border border-slate-700 p-5">
                <p className="text-xs font-bold uppercase text-slate-300">CiberCosmos IA (Fixo)</p>
                <p className="text-2xl sm:text-3xl font-black text-white mt-1">
                  {formatMoney(MONTHLY_PRICE)}
                  <span className="text-xs font-semibold text-slate-400"> /mês</span>
                </p>
                <p className="text-xs text-emerald-400 mt-1 font-semibold">0% de comissão — venda ilimitado!</p>
              </div>

              <div className="rounded-2xl bg-gradient-to-br from-emerald-500/20 to-teal-500/10 border border-emerald-500/40 p-5">
                <p className="text-xs font-bold uppercase text-emerald-300 flex items-center gap-1">
                  <TrendingUp className="w-3.5 h-3.5" /> Economia Líquida no Ano
                </p>
                <p className="text-2xl sm:text-3xl font-black text-emerald-400 mt-1">
                  {formatMoney(yearlySavings)}
                </p>
                <p className="text-xs text-emerald-200 mt-1 font-semibold">
                  ({formatMoney(monthlySavings)} livres todo mês no seu bolso!)
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 6 Superpoderes */}
      <section id="recursos" className="py-16 md:py-24">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400 mb-2">
              <Bot className="w-4 h-4" /> Tecnologia Feita para o Balcão Real
            </span>
            <h2 className="text-2xl sm:text-4xl font-black text-white">
              Tudo o que seu delivery precisa em um só lugar
            </h2>
            <p className="text-sm sm:text-base text-slate-400 mt-2">
              Desenvolvido ouvindo donos de espetarias, lanchonetes e pizzarias no dia a dia.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="bg-slate-900/80 border border-slate-800 hover:border-slate-700 rounded-2xl p-6 transition"
                >
                  <div className={`w-11 h-11 rounded-xl border flex items-center justify-center mb-4 ${f.color}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="text-lg font-extrabold text-white mb-2">{f.title}</h3>
                  <p className="text-sm text-slate-400 leading-relaxed">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Segmentos Atendidos — Comércio em Geral */}
      <section id="segmentos" className="py-16 border-t border-slate-800/80 bg-slate-950">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400 mb-2">
              <Store className="w-4 h-4" /> Para Todo o Comércio Local
            </span>
            <h2 className="text-2xl sm:text-4xl font-black text-white">
              Não atendemos só bares e deliveries
            </h2>
            <p className="text-sm sm:text-base text-slate-400 mt-2">
              Qualquer empresa que atende clientes pelo WhatsApp pode ter seu site próprio + IA trabalhando 24h
              personalizada com seus produtos, serviços e regras.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {SEGMENTS.map((seg) => {
              const Icon = seg.icon;
              return (
                <div
                  key={seg.title}
                  className="bg-slate-900 border border-slate-800 hover:border-emerald-500/40 rounded-2xl p-6 flex flex-col justify-between transition"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-4">
                      <div className={`w-11 h-11 rounded-xl border flex items-center justify-center ${seg.color}`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-[10px] font-bold uppercase px-2.5 py-1 rounded-full bg-slate-800 text-slate-300">
                        {seg.badge}
                      </span>
                    </div>
                    <h3 className="text-base font-extrabold text-white mb-2">{seg.title}</h3>
                    <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{seg.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Segurança e Privacidade Total */}
      <section id="seguranca" className="py-16 border-y border-slate-800/80 bg-slate-900/50">
        <div className="max-w-6xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-5 space-y-4">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-bold">
                <Lock className="w-3.5 h-3.5" /> Compromisso de Segurança & Privacidade
              </span>
              <h2 className="text-2xl sm:text-4xl font-black text-white leading-tight">
                Seu caixa e seus clientes são 100% seus.
              </h2>
              <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
                Na CiberCosmos IA, transparência e privacidade não são discurso — são travas reais no código
                do sistema.
              </p>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-2">
                <EyeOff className="w-6 h-6 text-emerald-400" />
                <h3 className="font-extrabold text-white text-base">
                  Relatórios Financeiros Exclusivos
                </h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Seus relatórios de faturamento e vendas só abrem no login da sua própria empresa —{" "}
                  <strong className="text-slate-200">
                    nem o administrador da plataforma tem acesso ao seu caixa
                  </strong>
                  .
                </p>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-2">
                <ShieldCheck className="w-6 h-6 text-emerald-400" />
                <h3 className="font-extrabold text-white text-base">Proteção Anti-Trote no Site</h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Telefone obrigatório, limite automático de pedidos por IP e opção de aceitar pedidos do site
                  somente com <strong className="text-slate-200">Pix antecipado</strong>.
                </p>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-2">
                <Server className="w-6 h-6 text-emerald-400" />
                <h3 className="font-extrabold text-white text-base">Ambiente Isolado & Nuvem 24h</h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Cada loja tem seu próprio login, cardápio e conexão WhatsApp isolados, rodando com criptografia
                  HTTPS e banco de dados dedicado em nuvem.
                </p>
              </div>

              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-2">
                <MapPin className="w-6 h-6 text-emerald-400" />
                <h3 className="font-extrabold text-white text-base">Seus Clientes Ficam com Você</h3>
                <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                  Ao contrário dos aplicativos tradicionais, o cliente conversa direto no{" "}
                  <strong className="text-slate-200">seu WhatsApp</strong> e pede no seu próprio link.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Como Funciona em 3 Passos */}
      <section className="py-16">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-10">
            <h2 className="text-2xl sm:text-4xl font-black text-white">
              Do zero ao WhatsApp vendendo sozinho em 3 passos
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                step: "01",
                title: "Envie seu cardápio",
                desc: "Mande fotos ou a lista dos seus produtos. Nós montamos sua loja e treinamos a IA com suas regras, taxas e promoções.",
              },
              {
                step: "02",
                title: "Escaneie o QR Code",
                desc: "No painel da sua loja, clique em Gerar QR Code e conecte o WhatsApp da loja em 10 segundos — sem perder conversas.",
              },
              {
                step: "03",
                title: "Receba e imprima no bar",
                desc: "A IA atende texto, áudio e GPS 24h por dia. Os pedidos caem no painel e já saem impressos com QR Code de rota!",
              },
            ].map((item) => (
              <div key={item.step} className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3">
                <span className="inline-block text-xs font-black px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  PASSO {item.step}
                </span>
                <h3 className="text-lg font-extrabold text-white">{item.title}</h3>
                <p className="text-sm text-slate-400 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Plano Único Transparente + Formulário 15 Dias Grátis */}
      <section id="plano" className="py-16 md:py-24 border-t border-slate-800/80 bg-gradient-to-b from-slate-900/60 to-slate-950">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Card do Plano */}
          <div className="lg:col-span-5 bg-slate-900 border-2 border-emerald-500/60 rounded-3xl p-7 sm:p-8 shadow-2xl shadow-emerald-500/10 space-y-6">
            <div>
              <span className="inline-block px-3 py-1 rounded-full bg-emerald-500 text-slate-950 text-xs font-black uppercase">
                Plano Completo • Sem Comissão
              </span>
              <h2 className="text-2xl font-black text-white mt-4">CiberCosmos IA Completo</h2>
              <p className="text-sm text-slate-400 mt-1">
                Tudo liberado para bares, deliveries, clínicas, salões e comércios locais.
              </p>
            </div>

            <div className="flex items-baseline gap-2 border-y border-slate-800 py-5">
              <span className="text-sm font-bold text-slate-400">R$</span>
              <span className="text-5xl font-black text-white tracking-tight">100</span>
              <span className="text-sm font-semibold text-slate-400">,00 / mês</span>
            </div>

            <ul className="space-y-3 text-sm text-slate-200">
              {[
                "15 dias grátis para testar na prática",
                "0% de comissão sobre seus pedidos",
                "Atendente IA 24h no WhatsApp (texto, áudio e GPS)",
                "Site próprio com cardápio, combos e cupons",
                "Comanda térmica automática com QR Code GPS",
                "Relatórios exclusivos com privacidade total",
                "Entrega do cardápio pronto (implantação assistida)",
                "Sem fidelidade — cancele quando quiser",
              ].map((benefit) => (
                <li key={benefit} className="flex items-start gap-2.5">
                  <Check className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                  <span>{benefit}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Formulário de Captação de Leads */}
          <div id="teste-gratis" className="lg:col-span-7 bg-slate-900 border border-slate-800 rounded-3xl p-7 sm:p-8 shadow-2xl">
            <div className="mb-6">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-400">
                <MessageCircle className="w-4 h-4" /> Prévia Instantânea com a Ayla IA
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-white mt-1">
                Solicite seus 15 dias grátis
              </h2>
              <p className="text-sm text-slate-400 mt-1">
                Preencha abaixo e a <b>Ayla</b> já prepara seu site na hora com um formulário guiado super fácil!
              </p>
            </div>

            <form onSubmit={handleLeadSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">Seu Nome *</label>
                  <input
                    required
                    value={leadForm.name}
                    onChange={(e) => setLeadForm({ ...leadForm, name: e.target.value })}
                    placeholder="Ex: Laura Silva"
                    className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 outline-none text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">Nome da Sua Empresa *</label>
                  <input
                    required
                    value={leadForm.business_name}
                    onChange={(e) => setLeadForm({ ...leadForm, business_name: e.target.value })}
                    placeholder="Ex: Salão Sempre Bela"
                    className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 outline-none text-sm text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">WhatsApp com DDD *</label>
                  <input
                    required
                    value={leadForm.whatsapp}
                    onChange={(e) => setLeadForm({ ...leadForm, whatsapp: e.target.value })}
                    placeholder="Ex: (65) 99999-9999"
                    className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 outline-none text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">Cidade / Estado</label>
                  <input
                    value={leadForm.city}
                    onChange={(e) => setLeadForm({ ...leadForm, city: e.target.value })}
                    placeholder="Ex: Pontes e Lacerda - MT"
                    className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 outline-none text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">Ramo do Negócio</label>
                <select
                  value={leadForm.segment}
                  onChange={(e) => setLeadForm({ ...leadForm, segment: e.target.value })}
                  className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 outline-none text-sm text-white"
                >
                  <option value="Bares, Espetarias & Restaurantes">Bares, Espetarias & Restaurantes</option>
                  <option value="Pizzaria / Hamburgueria / Delivery">Pizzaria / Hamburgueria / Delivery</option>
                  <option value="Clínica / Consultório / Estética">Clínica / Consultório / Estética</option>
                  <option value="Oficina Mecânica / Auto Center">Oficina Mecânica / Auto Center</option>
                  <option value="Barbearia / Salão de Beleza">Barbearia / Salão de Beleza</option>
                  <option value="Pet Shop / Loja / Comércio Local">Pet Shop / Loja / Comércio Local</option>
                  <option value="Distribuidora / Bebidas / Conveniência">Distribuidora / Bebidas / Conveniência</option>
                  <option value="Prestação de Serviços / Outro">Prestação de Serviços / Outro</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Seu E-mail válido (será seu login) *
                  </label>
                  <input
                    required
                    type="email"
                    autoComplete="email"
                    value={leadForm.email}
                    onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })}
                    placeholder="Ex: seunome@gmail.com"
                    className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 outline-none text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-300 mb-1.5">
                    Crie sua Senha do Painel (mín. 6) *
                  </label>
                  <input
                    required
                    type="password"
                    minLength={6}
                    autoComplete="new-password"
                    value={leadForm.password}
                    onChange={(e) => setLeadForm({ ...leadForm, password: e.target.value })}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 outline-none text-sm text-white"
                  />
                </div>
              </div>

              {leadFeedback.text && (
                <div
                  className={`p-3.5 rounded-xl text-sm font-semibold border ${
                    leadFeedback.type === "ok"
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-300"
                      : "bg-rose-500/15 border-rose-500/40 text-rose-300"
                  }`}
                >
                  {leadFeedback.text}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-slate-950 font-black text-base shadow-xl shadow-emerald-500/20 transition cursor-pointer"
              >
                {submitting ? "✨ Preparando seu site com a Ayla..." : "🚀 Quero Meus 15 Dias Grátis"}
              </button>

              <p className="text-[11px] text-center text-slate-500">
                Sem cartão de crédito • Prévia pronta em segundos • Cancelamento livre a qualquer momento.
              </p>
            </form>
          </div>
        </div>
      </section>

      {/* Footer Profissional */}
      <footer className="border-t border-slate-800/80 pt-12 pb-24 sm:pb-10 bg-slate-950">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-xs text-slate-400">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-600 flex items-center justify-center">
                  <svg viewBox="0 0 24 24" className="w-4 h-4 text-slate-950" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
                    <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
                    <ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(-24 12 12)" />
                    <circle cx="19.2" cy="8.8" r="1.4" fill="currentColor" stroke="none" />
                  </svg>
                </div>
                <div>
                  <strong className="text-white text-sm block leading-none">CiberCosmos IA</strong>
                  <span className="text-[10px] uppercase tracking-widest text-emerald-400 font-semibold">
                    Tecnologia & IA para Comércio Local
                  </span>
                </div>
              </div>
              <p className="leading-relaxed text-slate-500">
                Site próprio, atendimento inteligente 24h no WhatsApp por texto, áudio e voz, comanda térmica com QR
                Code GPS e privacidade financeira total.
              </p>
            </div>

            <div className="space-y-2.5">
              <p className="text-white font-extrabold uppercase tracking-wider text-[11px]">Navegação</p>
              <ul className="space-y-1.5">
                <li>
                  <a href="#calculadora" className="hover:text-emerald-400 transition">
                    Simulador de Economia vs Apps
                  </a>
                </li>
                <li>
                  <a href="#recursos" className="hover:text-emerald-400 transition">
                    Recursos & Diferenciais
                  </a>
                </li>
                <li>
                  <a href="#segmentos" className="hover:text-emerald-400 transition">
                    Bares, Clínicas, Salões & Lojas
                  </a>
                </li>
                <li>
                  <Link to={demoPath} target="_blank" className="hover:text-emerald-400 transition">
                    Ver Delivery Modelo ao Vivo
                  </Link>
                </li>
                {clinicDemoPath && (
                  <li>
                    <Link to={clinicDemoPath} target="_blank" className="hover:text-cyan-400 transition">
                      Ver Clínica Modelo ao Vivo
                    </Link>
                  </li>
                )}
                {workshopDemoPath && (
                  <li>
                    <Link to={workshopDemoPath} target="_blank" className="hover:text-amber-400 transition">
                      Ver Oficina Modelo ao Vivo
                    </Link>
                  </li>
                )}
                {clinicTvPath && (
                  <li>
                    <Link to={clinicTvPath} target="_blank" className="hover:text-emerald-400 transition">
                      Ver Modo TV Sala de Espera
                    </Link>
                  </li>
                )}
                <li>
                  <Link to="/admin" className="hover:text-emerald-400 transition">
                    Área do Cliente (Painel Admin)
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-2.5">
              <p className="text-white font-extrabold uppercase tracking-wider text-[11px]">
                Segurança & Legal (LGPD)
              </p>
              <ul className="space-y-1.5">
                <li>
                  <Link to="/termos" className="hover:text-emerald-400 transition">
                    Termos de Uso
                  </Link>
                </li>
                <li>
                  <Link to="/privacidade" className="hover:text-emerald-400 transition">
                    Política de Privacidade (LGPD)
                  </Link>
                </li>
                <li>
                  <a href="#seguranca" className="hover:text-emerald-400 transition">
                    Garantia de Privacidade do Caixa
                  </a>
                </li>
                <li>
                  <a href="#teste-gratis" className="text-emerald-400 font-bold hover:text-emerald-300 transition">
                    Solicitar 15 Dias Grátis →
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="pt-6 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-500">
            <span>© {new Date().getFullYear()} CiberCosmos IA. Todos os direitos reservados.</span>
            <span>0% comissão • R$ 100,00 fixos/mês • 15 dias grátis</span>
          </div>
        </div>
      </footer>
      {/* Consultor Virtual IA flutuante */}
      <WelcomeSplashModal
        isOpen={splashOpen}
        onClose={closeSplash}
        onStartTrial={() => {
          document.getElementById("teste-gratis")?.scrollIntoView({ behavior: "smooth" });
        }}
      />

      {preparingTrial && (
        <div className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-emerald-500/40 rounded-3xl p-6 max-w-sm w-full text-center space-y-3 shadow-2xl">
            <img
              src="/media/ayla-avatar.jpg"
              alt="Ayla preparando site"
              className="w-16 h-16 rounded-2xl object-cover border-2 border-emerald-400 mx-auto animate-pulse"
            />
            <h3 className="text-lg font-black text-white">Aguarde um instante... ✨</h3>
            <p className="text-xs text-slate-300 leading-relaxed">
              A <b>Ayla</b> está preparando o site e o painel de 15 dias grátis da{" "}
              <span className="text-emerald-300 font-bold">{leadForm.business_name || "sua empresa"}</span>!
            </p>
          </div>
        </div>
      )}

      {trialSession && (
        <TrialOnboardingWizard
          trialData={trialSession}
          ownerName={trialOwnerName}
          onClose={() => setTrialSession(null)}
        />
      )}

      {!preparingTrial && !trialSession && <SalesChatWidget />}
    </div>
  );
}
