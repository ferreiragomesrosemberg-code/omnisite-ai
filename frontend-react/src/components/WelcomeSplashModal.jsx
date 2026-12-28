import { useState, useRef, useEffect, useCallback } from "react";
import { X, ArrowRight, Volume2, VolumeX, Sparkles } from "lucide-react";

export default function WelcomeSplashModal({ isOpen, onClose, onStartTrial }) {
  const videoRef = useRef(null);
  const closeTimerRef = useRef(null);
  const [entered, setEntered] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [autoplayBlockedSound, setAutoplayBlockedSound] = useState(false);

  const triggerSmoothClose = useCallback(
    (afterClose) => {
      if (exiting) return;
      setExiting(true);
      if (videoRef.current) {
        try {
          videoRef.current.pause();
        } catch {
          // ignore
        }
      }
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      closeTimerRef.current = setTimeout(() => {
        setExiting(false);
        setEntered(false);
        onClose();
        if (typeof afterClose === "function") afterClose();
      }, 550);
    },
    [exiting, onClose]
  );

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!isOpen) {
      setEntered(false);
      setExiting(false);
      setAutoplayBlockedSound(false);
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.currentTime = 0;
      }
      return;
    }

    // Efeito cinematográfico de entrada suave
    const enterRaf = requestAnimationFrame(() => setEntered(true));

    // Autoplay imediato: tenta primeiro com som; se o navegador bloquear som antes do 1º toque,
    // inicia rodando suavemente sem precisar dar Play e mostra pílula elegante "Ativar Som"!
    const v = videoRef.current;
    if (v) {
      v.currentTime = 0;
      v.muted = false;
      const p = v.play();
      if (p && typeof p.then === "function") {
        p.then(() => {
          setIsMuted(false);
          setAutoplayBlockedSound(false);
        }).catch(() => {
          v.muted = true;
          setIsMuted(true);
          setAutoplayBlockedSound(true);
          v.play().catch(() => {});
        });
      }
    }

    return () => cancelAnimationFrame(enterRaf);
  }, [isOpen]);

  if (!isOpen) return null;

  function handleToggleSound() {
    const v = videoRef.current;
    if (!v) return;
    if (v.muted) {
      v.muted = false;
      setIsMuted(false);
      setAutoplayBlockedSound(false);
      v.play().catch(() => {});
    } else {
      v.muted = true;
      setIsMuted(true);
    }
  }

  function handleVideoEnded() {
    // Usuário assistiu até o fim: sai suavemente com efeito direto para a página!
    triggerSmoothClose();
  }

  return (
    <div
      className={`fixed inset-0 z-[80] bg-slate-950/92 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto transition-all duration-500 ease-out ${
        exiting
          ? "opacity-0 backdrop-blur-none pointer-events-none"
          : entered
          ? "opacity-100"
          : "opacity-0"
      }`}
    >
      <div
        className={`relative w-full max-w-4xl bg-slate-900 border border-emerald-500/40 rounded-3xl shadow-2xl shadow-emerald-500/15 overflow-hidden my-auto transition-all duration-500 ease-out ${
          exiting
            ? "opacity-0 scale-105 -translate-y-4 blur-[2px]"
            : entered
            ? "opacity-100 scale-100 translate-y-0"
            : "opacity-0 scale-95 translate-y-6"
        }`}
      >
        {/* Topo da tela de boas-vindas */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-800/90 flex items-center justify-between gap-3 bg-slate-950/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-extrabold uppercase tracking-wider shrink-0">
              <Sparkles className="w-3.5 h-3.5" /> Bem-vindo à CiberCosmos IA
            </span>
            <span className="hidden sm:inline text-xs text-slate-400 truncate">
              Apresentação rápida com a Ayla (37s)
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleSound}
              className={`px-3 py-1.5 rounded-xl border text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer ${
                isMuted
                  ? "bg-emerald-500 hover:bg-emerald-400 border-emerald-400 text-slate-950 animate-pulse"
                  : "bg-slate-800 hover:bg-slate-700 border-slate-700 text-emerald-300"
              }`}
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              <span className="hidden sm:inline">{isMuted ? "Ativar Som" : "Som Ativo"}</span>
            </button>

            <button
              type="button"
              onClick={() => triggerSmoothClose()}
              className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 hover:text-white text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer"
            >
              Pular <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Player HD 16:9 com autoplay imediato e saída automática ao finalizar */}
        <div className="relative aspect-video bg-slate-950">
          <video
            ref={videoRef}
            src="/media/ayla-cibercosmos.mp4"
            poster="/media/ayla-poster.jpg"
            autoPlay
            controls
            playsInline
            onEnded={handleVideoEnded}
            className="w-full h-full object-contain"
          />

          {/* Pílula discreta sobre o vídeo caso o navegador tenha bloqueado som antes do 1º toque */}
          {autoplayBlockedSound && isMuted && !exiting && (
            <button
              type="button"
              onClick={handleToggleSound}
              className="absolute bottom-14 left-1/2 -translate-x-1/2 px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs sm:text-sm shadow-2xl shadow-emerald-500/40 flex items-center gap-2 transition hover:scale-105 cursor-pointer"
            >
              <Volume2 className="w-4 h-4" /> Toque para ouvir a Ayla com som
            </button>
          )}
        </div>

        {/* Rodapé mantendo as opções rápidas */}
        <div className="px-4 sm:px-6 py-3 bg-slate-950/80 border-t border-slate-800/90 flex flex-wrap items-center justify-between gap-3 text-xs">
          <button
            type="button"
            onClick={() => triggerSmoothClose(onStartTrial)}
            className="px-3.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 font-extrabold flex items-center gap-1.5 cursor-pointer transition"
          >
            🚀 Quero Testar 15 Dias Grátis
          </button>
          <button
            type="button"
            onClick={() => triggerSmoothClose()}
            className="text-slate-300 hover:text-emerald-400 font-bold flex items-center gap-1 cursor-pointer transition"
          >
            Ir direto para a página inicial <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
