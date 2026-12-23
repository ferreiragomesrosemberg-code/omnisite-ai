import { useEffect, useState } from "react";
import { Download, Smartphone, X, Share } from "lucide-react";

// Guarda o evento globalmente para sobreviver trocas de rota SPA no React Router
let cachedPromptEvent = null;

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    cachedPromptEvent = e;
    window.dispatchEvent(new Event("cibercosmos:pwa-ready"));
  });
  window.addEventListener("appinstalled", () => {
    cachedPromptEvent = null;
    window.dispatchEvent(new Event("cibercosmos:pwa-installed"));
  });
}

function isStandaloneMode() {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia?.("(display-mode: standalone)").matches ||
    window.navigator?.standalone === true
  );
}

function isIosSafari() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const iOS = /iPad|iPhone|iPod/.test(ua);
  const webkit = /WebKit/.test(ua);
  const notCriOS = !/CriOS|FxiOS|OPiOS/.test(ua);
  return iOS && webkit && notCriOS;
}

export default function InstallAppButton({
  appName = "CiberCosmos IA",
  variant = "pill", // "pill" | "sidebar"
  className = "",
}) {
  const [promptEvent, setPromptEvent] = useState(cachedPromptEvent);
  const [installed, setInstalled] = useState(isStandaloneMode);
  const [showIosGuide, setShowIosGuide] = useState(false);

  const ios = isIosSafari();

  useEffect(() => {
    function onReady() {
      setPromptEvent(cachedPromptEvent);
    }
    function onInstalled() {
      setPromptEvent(null);
      setInstalled(true);
    }
    window.addEventListener("cibercosmos:pwa-ready", onReady);
    window.addEventListener("cibercosmos:pwa-installed", onInstalled);
    return () => {
      window.removeEventListener("cibercosmos:pwa-ready", onReady);
      window.removeEventListener("cibercosmos:pwa-installed", onInstalled);
    };
  }, []);

  if (installed) return null;

  // No modo "pill" (Navbar / Storefront), só aparece quando o aparelho realmente suporta instalar (Android/Chrome/Edge ou iPhone Safari)
  // No modo "sidebar" (Admin), sempre aparece para o dono poder instalar ou ver a instrução rápida!
  const canTriggerNative = Boolean(promptEvent);
  if (variant === "pill" && !canTriggerNative && !ios) return null;

  async function handleInstallClick() {
    if (promptEvent) {
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice?.outcome === "accepted") {
          cachedPromptEvent = null;
          setPromptEvent(null);
          setInstalled(true);
        }
      } catch {
        // ignora cancelamento
      }
      return;
    }
    setShowIosGuide(true);
  }

  return (
    <>
      {variant === "sidebar" ? (
        <button
          type="button"
          onClick={handleInstallClick}
          className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-emerald-300 hover:bg-slate-800 hover:text-emerald-200 font-semibold text-sm transition cursor-pointer ${className}`}
          title={`Instalar ${appName} como aplicativo na tela inicial`}
        >
          <Smartphone className="w-4 h-4 text-emerald-400" /> Instalar App no Celular
        </button>
      ) : (
        <button
          type="button"
          onClick={handleInstallClick}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer whitespace-nowrap ${className}`}
          title={`Instalar ${appName} como aplicativo na tela inicial`}
        >
          <Download className="w-3.5 h-3.5" /> Instalar App
        </button>
      )}

      {showIosGuide && (
        <div
          className="fixed inset-0 z-[70] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-slate-900 border border-slate-700 text-white p-6 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-black text-base leading-tight">
                    Instalar {appName}
                  </h3>
                  <p className="text-xs text-slate-400">
                    Funciona como App nativo sem ocupar espaço!
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {ios ? (
              <ol className="space-y-2.5 text-xs sm:text-sm text-slate-200">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-500 text-slate-950 font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Toque no botão <strong className="text-white inline-flex items-center gap-1"><Share className="w-3.5 h-3.5 text-sky-400 inline" /> Compartilhar</strong> na barra inferior do Safari.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-500 text-slate-950 font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Role e toque em <strong className="text-emerald-300">"Adicionar à Tela de Início"</strong> e depois em <strong className="text-white">Adicionar</strong>.
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs sm:text-sm text-slate-200">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-500 text-slate-950 font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    No menu do navegador (<strong>⋮</strong> no canto superior direito do Chrome/Edge), toque em <strong className="text-emerald-300">"Instalar aplicativo"</strong> ou <strong className="text-emerald-300">"Adicionar à tela inicial"</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-emerald-500 text-slate-950 font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Confirme em <strong className="text-white">Instalar</strong> — o ícone já aparece na tela inicial do seu celular ou PC!
                  </span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="w-full py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-sm transition cursor-pointer"
            >
              Entendi!
            </button>
          </div>
        </div>
      )}
    </>
  );
}
