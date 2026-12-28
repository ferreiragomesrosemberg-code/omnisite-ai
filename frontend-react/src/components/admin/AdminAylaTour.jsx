import { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  ChevronLeft,
  ChevronRight,
  Volume2,
  Square,
  Loader2,
  Sparkles,
  CheckCircle2,
} from "lucide-react";
import { API_BASE_URL } from "../../services/api";

function buildStepsFor(role, businessType) {
  if (role === "admin") {
    return [
      {
        key: "companies",
        tab: "companies",
        title: "Central de Empresas & Bônus VIP",
        badge: "Super Admin",
        text: "Olá! Sou a Ayla, sua guia na CiberCosmos IA. Aqui em Empresas você cria novas contas, escolhe o segmento (Delivery, Clínica ou Oficina), controla os 15 dias grátis e libera o bônus VIP de Avatar IA em foto ou vídeo!",
      },
      {
        key: "proposal",
        tab: "proposal",
        title: "Proposta Comercial em PDF (Kit Vendedor)",
        badge: "Vendas",
        text: "Aqui em Proposta PDF você digita o nome de qualquer comércio, escolhe o segmento e gera em 1 clique uma proposta executiva A4 com QR Code + mensagem pronta pra mandar no WhatsApp do cliente!",
      },
      {
        key: "leads",
        tab: "leads",
        title: "Interessados (Leads do Site)",
        badge: "Comercial",
        text: "Toda vez que alguém preencher 'Solicite seus 15 dias grátis' na página inicial da CiberCosmos IA, o contato cai organizadinho aqui com botão direto para chamar no WhatsApp.",
      },
      {
        key: "whatsapp",
        tab: "whatsapp",
        title: "WhatsApp IA Multi-tenant",
        badge: "Automação",
        text: "Aqui você conecta ou testa o atendimento por IA de cada empresa — funcionando com texto, áudio, GPS e leitura de fotos de guias médicas ou luzes do painel!",
      },
      {
        key: "qr",
        tab: null,
        title: "Modo TV, Placa QR Code & App Instalável",
        badge: "Diferenciais",
        text: "No final do menu lateral você abre o Modo TV em nuvem, gera a Placa QR Code pronta pra imprimir no balcão e instala o painel como App no celular. Tudo pronto para encantar seus clientes!",
      },
    ];
  }

  if (businessType === "salon") {
    return [
      {
        key: "companies",
        tab: "companies",
        title: "Bem-vindo! Configure sua Barbearia / Salão",
        badge: "Passo Inicial",
        text: "Olá! Eu sou a Ayla, sua guia na CiberCosmos IA. Aqui em Minha Empresa você cadastra seus serviços (corte, barba, escova, manicure), sua equipe de profissionais, fotos, banner e troca entre 4 modelos de visual sem perder nada!",
      },
      {
        key: "appointments",
        tab: "appointments",
        title: "Agenda de Horários & Aviso no WhatsApp",
        badge: "Agenda",
        text: "Aqui você acompanha todos os clientes agendados por horário e profissional, confirma em 1 clique e o sistema envia lembrete direto no WhatsApp sem choque de horário!",
      },
      {
        key: "whatsapp",
        tab: "whatsapp",
        title: "Atendente IA 24h no WhatsApp",
        badge: "WhatsApp IA",
        text: "Conecte o WhatsApp do seu salão/barbearia por QR Code em 10 segundos. Enquanto você está atendendo na cadeira, a IA responde preços, horários livres e agenda clientes automaticamente!",
      },
      {
        key: "customers",
        tab: "customers",
        title: "Clientes (CRM) & Relatórios Privados",
        badge: "Gestão Privada",
        text: "Sua base de clientes é 100% privada. Veja quem não volta há mais de 15 dias e mande um convite no WhatsApp em 1 clique pra encher sua agenda!",
      },
      {
        key: "tv",
        tab: null,
        title: "Modo TV, Placa QR Code & App no Celular",
        badge: "Diferenciais",
        text: "Coloque sua tabela de preços e promos na TV do salão, imprima sua Placa QR Code de agendamento pro espelho/balcão e instale este painel como App no seu celular!",
      },
    ];
  }

  if (businessType === "clinic") {
    return [
      {
        key: "companies",
        tab: "companies",
        title: "Bem-vindo! Configure sua Clínica",
        badge: "Passo Inicial",
        text: "Olá! Eu sou a Ayla, sua guia na CiberCosmos IA. Aqui em Minha Empresa você edita especialidades, equipe de profissionais, convênios, faixa de avisos da TV e troca o visual do site entre 4 modelos de layout sem perder nenhum dado!",
      },
      {
        key: "appointments",
        tab: "appointments",
        title: "Agenda / Consultas & Aviso no Zap",
        badge: "Agenda",
        text: "Aqui você acompanha todos os agendamentos por especialista, visualiza fotos de guias médicas ou pedidos de exames enviados pelos pacientes e envia confirmação automática no WhatsApp ao mudar o status!",
      },
      {
        key: "whatsapp",
        tab: "whatsapp",
        title: "Recepcionista Virtual IA no WhatsApp 24h",
        badge: "WhatsApp IA",
        text: "Conecte o WhatsApp da clínica em 10 segundos por QR Code sem perder seu celular. A IA informa convênios, agenda sem horário duplo, lê foto de guias e pausa sozinha se sua recepção responder manualmente!",
      },
      {
        key: "customers",
        tab: "customers",
        title: "Pacientes (CRM) & Relatórios Privados",
        badge: "Gestão Privada",
        text: "Sua lista de pacientes e relatórios são 100% exclusivos do seu login. Exporte para Excel em 1 clique, filtre pacientes sumidos há mais de 15 dias e mande lembrete de retorno direto no WhatsApp!",
      },
      {
        key: "tv",
        tab: null,
        title: "Modo TV Sala de Espera & Placa QR Code",
        badge: "Experiência VIP",
        text: "Abra o Modo TV em qualquer Smart TV da recepção (sem pen-drive!), gere sua Placa QR Code para imprimir no balcão e instale este painel como App no seu celular. Bom trabalho!",
      },
    ];
  }

  if (businessType === "workshop") {
    return [
      {
        key: "companies",
        tab: "companies",
        title: "Bem-vindo! Configure sua Oficina",
        badge: "Passo Inicial",
        text: "Olá! Eu sou a Ayla, sua guia na CiberCosmos IA. Aqui em Minha Empresa você cadastra revisões, alinhamento, combos, equipe técnica e pode alternar entre 4 modelos de visual para o site da sua oficina!",
      },
      {
        key: "appointments",
        tab: "appointments",
        title: "Agenda / OS & Aviso de Carro Pronto",
        badge: "Pátio Organizado",
        text: "Acompanhe os carros agendados com modelo e placa, veja fotos de luzes acesas no painel analisadas pela IA e, ao marcar como Concluído, o sistema avisa o cliente no WhatsApp que o carro está pronto!",
      },
      {
        key: "whatsapp",
        tab: "whatsapp",
        title: "Atendente IA Mãos Livres no WhatsApp 24h",
        badge: "WhatsApp IA",
        text: "Conecte seu WhatsApp por QR Code sem perder o celular. Enquanto sua equipe trabalha nos veículos, a IA responde valores, analisa fotos do painel e agenda horários livres automaticamente!",
      },
      {
        key: "customers",
        tab: "customers",
        title: "Clientes & Veículos (CRM) + Relatórios",
        badge: "Retorno Garantido",
        text: "Seus clientes e relatórios são 100% privados. Exporte para Excel ou clique em 'Chamar no Zap' para lembrar revisões preventivas e trocas de óleo dos clientes antigos!",
      },
      {
        key: "qr",
        tab: null,
        title: "Placa QR Code, Modo TV & App no Celular",
        badge: "Profissionalismo",
        text: "Imprima sua Placa QR Code para o balcão, coloque o Modo TV na sala de espera com avisos em nuvem e instale o painel como App no seu celular. Boas revisões!",
      },
    ];
  }

  // Padrão: Delivery / Bar / Comércio
  return [
    {
      key: "companies",
      tab: "companies",
      title: "Bem-vindo! Monte seu Cardápio & Visual",
      badge: "Passo Inicial",
      text: "Olá! Eu sou a Ayla, sua guia na CiberCosmos IA. Aqui em Minha Empresa você edita produtos, fotos, taxa por bairro, cupons, promoções e troca entre 4 modelos de layout em 1 clique sem perder nada!",
    },
    {
      key: "orders",
      tab: "orders",
      title: "Pedidos ao Vivo & Comanda com QR GPS",
      badge: "Balcão & Cozinha",
      text: "Todos os pedidos do site e do WhatsApp caem aqui ao vivo com aviso sonoro! Você imprime a comanda térmica 80mm já com QR Code de rota do Google Maps pro motoboy apenas apontar a câmera.",
    },
    {
      key: "whatsapp",
      tab: "whatsapp",
      title: "Atendente IA no WhatsApp 24h (Texto & Áudio)",
      badge: "WhatsApp IA",
      text: "Conecte seu WhatsApp por QR Code sem perder suas conversas. A IA lê texto, ouve áudios dos clientes, soma a taxa do bairro e pausa sozinha se você responder alguém manualmente no celular!",
    },
    {
      key: "customers",
      tab: "customers",
      title: "Clientes (CRM) & Relatórios 100% Privados",
      badge: "Seu Caixa é Só Seu",
      text: "Veja quem mais pede na sua loja, exporte sua base pro Excel e mande promoções no Zap em 1 clique! E nos Relatórios você acompanha seu faturamento e economia vs aplicativos com privacidade total.",
    },
    {
      key: "qr",
      tab: null,
      title: "Placa QR Code, Modo TV & App Instalável",
      badge: "Venda Mais",
      text: "Imprima a Placa QR Code para mesas e balcão, ative o Modo TV no salão sem pen-drive e instale o painel como App no seu celular. Boas vendas com 0% de comissão!",
    },
  ];
}

export default function AdminAylaTour({
  isOpen,
  onClose,
  role,
  businessType,
  onStepChange,
}) {
  const steps = useMemo(
    () => buildStepsFor(role, businessType),
    [role, businessType]
  );
  const [stepIdx, setStepIdx] = useState(0);
  const [loadingAudio, setLoadingAudio] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const audioRef = useRef(null);
  const audioUrlRef = useRef(null);
  const audioReqIdRef = useRef(0);
  const talkingVideoRef = useRef(null);

  const current = steps[stepIdx] || steps[0];

  // Sincronia exata: vídeo da Ayla falando SÓ roda quando o som realmente começou!
  useEffect(() => {
    const vid = talkingVideoRef.current;
    if (!vid) return;
    if (isSpeaking) {
      vid.play().catch(() => {});
    } else {
      vid.pause();
    }
  }, [isSpeaking, isOpen]);

  // Reinicia no passo 0 ao abrir
  useEffect(() => {
    if (isOpen) {
      setStepIdx(0);
    } else {
      stopAudio();
    }
  }, [isOpen]);

  // Notifica o Admin.jsx qual item do menu destacar
  useEffect(() => {
    if (!isOpen) {
      onStepChange?.(null);
      return;
    }
    onStepChange?.(current);
  }, [isOpen, stepIdx, current]);

  useEffect(() => {
    return () => stopAudio();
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
    setLoadingAudio(false);
    setIsSpeaking(false);
  }

  async function handleSpeakStep() {
    if (isSpeaking || loadingAudio) {
      stopAudio();
      return;
    }
    stopAudio();
    const reqId = audioReqIdRef.current;
    const text = `${current.title}. ${current.text}`;
    setLoadingAudio(true);

    try {
      const res = await fetch(`${API_BASE_URL}/tts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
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
        setLoadingAudio(false);
        setIsSpeaking(true);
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
      setLoadingAudio(false);
      if ("speechSynthesis" in window) {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = "pt-BR";
        utter.onstart = () => {
          if (reqId !== audioReqIdRef.current) return;
          setIsSpeaking(true);
        };
        utter.onend = () => {
          if (reqId !== audioReqIdRef.current) return;
          setIsSpeaking(false);
        };
        utter.onerror = () => {
          if (reqId !== audioReqIdRef.current) return;
          setIsSpeaking(false);
        };
        window.speechSynthesis.speak(utter);
      }
    }
  }

  function goToStep(nextIdx) {
    stopAudio();
    setStepIdx(nextIdx);
  }

  function handleFinish() {
    stopAudio();
    onClose?.();
  }

  if (!isOpen) return null;

  const isFirst = stepIdx === 0;
  const isLast = stepIdx === steps.length - 1;

  return (
    <div
      className="fixed bottom-4 left-3 right-3 sm:left-auto sm:bottom-6 sm:right-6 z-[60] sm:w-[440px] max-w-[440px] flex flex-col items-end"
      role="dialog"
      aria-label="Guia interativo do painel com a Ayla"
    >
      {/* Ayla 100% transparente solta por cima do painel entrando na cena! */}
      <div
        onClick={handleSpeakStep}
        title={isSpeaking ? "Clique para silenciar" : "Clique para ouvir a Ayla explicar"}
        className="relative -mb-4 mr-4 z-10 w-36 h-40 sm:w-44 sm:h-48 cursor-pointer select-none ayla-hologram-enter"
      >
        <div
          className={`pointer-events-none absolute inset-4 rounded-full blur-2xl transition-all duration-500 ${
            isSpeaking ? "bg-emerald-400/35" : loadingAudio ? "bg-cyan-400/30" : "bg-emerald-500/15"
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
        <div className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 w-28 h-1 rounded-full bg-gradient-to-r from-transparent via-emerald-400 to-transparent" />
      </div>

      <div className="w-full bg-slate-950/95 backdrop-blur-md text-white rounded-3xl border-2 border-emerald-500/50 shadow-2xl shadow-emerald-950/60 overflow-hidden">
        {/* Topo do balãozinho da Ayla */}
        <div className="px-4 py-3 bg-gradient-to-r from-emerald-600/25 via-slate-900 to-cyan-600/20 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-black uppercase tracking-wider">
              {stepIdx + 1} de {steps.length}
            </span>
            <span className="text-xs font-bold text-emerald-300 flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" /> Guia com a Ayla • {current.badge}
            </span>
          </div>
          <button
            type="button"
            onClick={handleFinish}
            className="text-xs font-bold text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
            title="Pular guia"
          >
            Pular <X className="w-4 h-4" />
          </button>
        </div>

        {/* Explicação + Botão Ouvir */}
        <div className="p-4 sm:p-5 space-y-2.5">
          <h3 className="font-black text-sm sm:text-base text-white leading-snug">
            {current.title}
          </h3>
          <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed">
            {current.text}
          </p>
          <button
            type="button"
            onClick={handleSpeakStep}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-extrabold transition cursor-pointer ${
              isSpeaking
                ? "bg-emerald-500/20 border border-emerald-400/40 text-emerald-300"
                : loadingAudio
                ? "bg-cyan-500/20 border border-cyan-400/40 text-cyan-300"
                : "bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200"
            }`}
          >
            {loadingAudio ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" /> Preparando voz...
              </>
            ) : isSpeaking ? (
              <>
                <Square className="w-3 h-3 fill-current" /> Parar voz da Ayla
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> Ouvir a Ayla explicar
              </>
            )}
          </button>
        </div>

        {/* Rodapé com pontinhos e botões Anterior / Próximo */}
        <div className="px-4 py-3 bg-slate-900/90 border-t border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {steps.map((s, i) => (
              <button
                key={s.key}
                type="button"
                onClick={() => goToStep(i)}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  i === stepIdx
                    ? "w-6 bg-emerald-400"
                    : "w-2 bg-slate-700 hover:bg-slate-600"
                }`}
                aria-label={`Ir para passo ${i + 1}`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2">
            {!isFirst && (
              <button
                type="button"
                onClick={() => goToStep(stepIdx - 1)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Anterior
              </button>
            )}
            {isLast ? (
              <button
                type="button"
                onClick={handleFinish}
                className="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black inline-flex items-center gap-1.5 shadow transition cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Concluir Guia
              </button>
            ) : (
              <button
                type="button"
                onClick={() => goToStep(stepIdx + 1)}
                className="px-4 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black inline-flex items-center gap-1 shadow transition cursor-pointer"
              >
                Próximo <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
