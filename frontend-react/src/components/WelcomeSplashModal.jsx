import { useState, useRef, useEffect } from "react";
import { Play, X, ArrowRight, Volume2, RotateCcw, Sparkles } from "lucide-react";

export default function WelcomeSplashModal({ isOpen, onClose, onStartTrial }) {
  const videoRef = useRef(null);
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setStarted(false);
      setEnded(false);
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.currentTime = 0;
      }
    }
  }, [isOpen]);

  if (!isOpen) return null;

  function handlePlayWithSound() {
    setEnded(false);
    setStarted(true);
    setTimeout(() => {
      if (videoRef.current) {
        videoRef.current.muted = false;
        videoRef.current.play().catch(() => {});
      }
    }, 30);
  }

  function handleReplay() {
    setEnded(false);
    setStarted(true);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.muted = false;
      videoRef.current.play().catch(() => {});
    }
  }

  return (
    <div className="fixed inset-0 z-[80] bg-slate-950/92 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-emerald-500/40 rounded-3xl shadow-2xl shadow-emerald-500/15 overflow-hidden my-auto">
        {/* Topo da tela de boas-vindas */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-800/90 flex items-center justify-between gap-3 bg-slate-950/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-extrabold uppercase tracking-wider shrink-0">
              <Sparkles className="w-3.5 h-3.5" /> Bem-vindo à CiberCosmos IA
            </span>
            <span className="hidden sm:inline text-xs text-slate-400 truncate">
              Conheça a plataforma com a Ayla em 37 segundos
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 hover:text-white text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer shrink-0"
          >
            Pular apresentação <X className="w-4 h-4" />
          </button>
        </div>

        {/* Player HD 16:9 com capa clicável para som limpo garantido */}
        <div className="relative aspect-video bg-slate-950">
          <video
            ref={videoRef}
            src="/media/ayla-cibercosmos.mp4"
            poster="/media/ayla-poster.jpg"
            controls={started && !ended}
            playsInline
            onPlay={() => {
              setStarted(true);
              setEnded(false);
            }}
            onEnded={() => setEnded(true)}
            className="w-full h-full object-contain"
          />

          {/* Sobreposição inicial antes do clique (garante 100% áudio ativado em todos os celulares/PCs) */}
          {!started && !ended && (
            <button
              type="button"
              onClick={handlePlayWithSound}
              className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent flex flex-col items-center justify-center gap-4 group cursor-pointer transition"
              aria-label="Assistir apresentação com áudio"
            >
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-emerald-500 group-hover:bg-emerald-400 text-slate-950 flex items-center justify-center shadow-2xl shadow-emerald-500/40 group-hover:scale-105 transition">
                <Play className="w-9 h-9 sm:w-11 sm:h-11 fill-slate-950 ml-1" />
              </div>
              <div className="px-5 py-2.5 rounded-2xl bg-slate-950/85 border border-emerald-500/40 backdrop-blur-md text-center">
                <p className="text-sm sm:text-base font-black text-white flex items-center justify-center gap-2">
                  <Volume2 className="w-4 h-4 text-emerald-400" /> Clique para ouvir a Ayla (37s)
                </p>
                <p className="text-[11px] sm:text-xs text-slate-300 mt-0.5">
                  Delivery • Clínicas • Oficinas • 4 Layouts • Modo TV • IA 24h
                </p>
              </div>
            </button>
          )}

          {/* Tela final ao terminar o vídeo */}
          {ended && (
            <div className="absolute inset-0 bg-slate-950/88 backdrop-blur-xs flex flex-col items-center justify-center p-6 text-center space-y-5">
              <div className="space-y-1.5 max-w-lg">
                <span className="inline-block px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-xs font-extrabold uppercase">
                  R$ 100,00 fixos/mês • 0% Comissão
                </span>
                <h3 className="text-2xl sm:text-3xl font-black text-white">
                  Pronto para colocar a IA no seu negócio?
                </h3>
                <p className="text-xs sm:text-sm text-slate-300">
                  Teste grátis por 15 dias sem cartão ou explore nossos modelos reais ao vivo agora mesmo.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    if (onStartTrial) onStartTrial();
                  }}
                  className="px-6 py-3 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm shadow-xl shadow-emerald-500/25 flex items-center gap-2 cursor-pointer transition"
                >
                  🚀 Quero Testar 15 Dias Grátis <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-bold text-sm cursor-pointer transition"
                >
                  Ver Modelos ao Vivo
                </button>
                <button
                  type="button"
                  onClick={handleReplay}
                  className="px-4 py-3 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-300 font-bold text-xs flex items-center gap-1.5 cursor-pointer transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Rever
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Rodapé discreto */}
        <div className="px-4 sm:px-6 py-3 bg-slate-950/80 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-3 text-xs">
          <p className="text-slate-400">
            Apresentação oficial • <strong className="text-emerald-400">Ayla — CiberCosmos IA</strong>
          </p>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-300 hover:text-emerald-400 font-bold flex items-center gap-1 cursor-pointer transition"
          >
            Ir direto para a página inicial <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
