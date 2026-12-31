import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, Trash2, X, XCircle } from "lucide-react";

const DialogContext = createContext(null);

const TONE_STYLES = {
  danger: {
    bar: "from-rose-500 via-red-500 to-orange-500",
    iconWrap: "bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/30",
    confirmBtn:
      "bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white shadow-lg shadow-rose-950/50",
    toastBorder: "border-rose-500/35",
    Icon: Trash2,
  },
  warning: {
    bar: "from-amber-400 via-orange-500 to-amber-500",
    iconWrap: "bg-amber-500/15 text-amber-300 ring-1 ring-amber-400/30",
    confirmBtn:
      "bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 shadow-lg shadow-amber-950/40",
    toastBorder: "border-amber-400/35",
    Icon: AlertTriangle,
  },
  success: {
    bar: "from-emerald-400 via-teal-400 to-cyan-400",
    iconWrap: "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/30",
    confirmBtn:
      "bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 shadow-lg shadow-emerald-950/40",
    toastBorder: "border-emerald-400/35",
    Icon: CheckCircle2,
  },
  error: {
    bar: "from-rose-500 via-pink-500 to-red-500",
    iconWrap: "bg-rose-500/15 text-rose-400 ring-1 ring-rose-500/30",
    confirmBtn:
      "bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white shadow-lg shadow-rose-950/50",
    toastBorder: "border-rose-500/40",
    Icon: XCircle,
  },
  info: {
    bar: "from-cyan-400 via-sky-400 to-emerald-400",
    iconWrap: "bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/30",
    confirmBtn:
      "bg-gradient-to-r from-cyan-500 to-emerald-500 hover:from-cyan-400 hover:to-emerald-400 text-slate-950 shadow-lg shadow-cyan-950/40",
    toastBorder: "border-cyan-400/35",
    Icon: Info,
  },
};

export function DialogProvider({ children }) {
  const [modal, setModal] = useState(null);
  const [toasts, setToasts] = useState([]);
  const resolverRef = useRef(null);
  const confirmBtnRef = useRef(null);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const toast = useCallback(
    (input) => {
      const opts = typeof input === "string" ? { message: input } : input || {};
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const tone = opts.tone || "info";
      const duration = opts.duration ?? 5000;
      const item = {
        id,
        title: opts.title || "",
        message: opts.message || "",
        tone,
      };
      setToasts((prev) => [...prev.slice(-3), item]);
      if (duration > 0) {
        window.setTimeout(() => dismissToast(id), duration);
      }
      return id;
    },
    [dismissToast]
  );

  const closeModal = useCallback((result) => {
    const resolve = resolverRef.current;
    resolverRef.current = null;
    setModal(null);
    if (resolve) resolve(result);
  }, []);

  const confirm = useCallback((input) => {
    const opts = typeof input === "string" ? { message: input } : input || {};
    return new Promise((resolve) => {
      if (resolverRef.current) {
        resolverRef.current(false);
      }
      resolverRef.current = resolve;
      setModal({
        mode: "confirm",
        title: opts.title || "Confirmar ação",
        message: opts.message || "",
        detail: opts.detail || "",
        confirmText: opts.confirmText || "Confirmar",
        cancelText: opts.cancelText || "Cancelar",
        tone: opts.tone || "danger",
      });
    });
  }, []);

  const alert = useCallback(
    (input) => {
      const opts = typeof input === "string" ? { message: input } : input || {};
      if (opts.modal) {
        return new Promise((resolve) => {
          if (resolverRef.current) {
            resolverRef.current(false);
          }
          resolverRef.current = resolve;
          setModal({
            mode: "alert",
            title: opts.title || "Aviso",
            message: opts.message || "",
            detail: opts.detail || "",
            confirmText: opts.confirmText || "Entendi",
            tone: opts.tone || "info",
          });
        });
      }
      toast({
        title: opts.title || (opts.tone === "success" ? "Tudo certo" : "Atenção"),
        message: opts.message || "",
        tone: opts.tone || "warning",
        duration: opts.duration ?? 5200,
      });
      return Promise.resolve(true);
    },
    [toast]
  );

  useEffect(() => {
    if (!modal) return undefined;
    const timer = window.setTimeout(() => confirmBtnRef.current?.focus(), 30);
    const onKeyDown = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeModal(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [modal, closeModal]);

  const value = useMemo(() => ({ confirm, alert, toast }), [confirm, alert, toast]);
  const modalStyle = modal ? TONE_STYLES[modal.tone] || TONE_STYLES.info : null;
  const ModalIcon = modalStyle?.Icon || Info;

  return (
    <DialogContext.Provider value={value}>
      {children}

      {/* Pilha de notificações Toast (canto superior direito) */}
      {toasts.length > 0 && (
        <div
          className="fixed top-4 right-4 z-[9998] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
          aria-live="polite"
        >
          {toasts.map((t) => {
            const st = TONE_STYLES[t.tone] || TONE_STYLES.info;
            const TIcon = st.Icon;
            return (
              <div
                key={t.id}
                className={`pointer-events-auto relative overflow-hidden rounded-2xl bg-[#0b1224]/95 border ${st.toastBorder} shadow-2xl shadow-black/60 backdrop-blur-xl text-slate-100 animate-in fade-in slide-in-from-top-2 duration-200`}
              >
                <div className={`h-0.5 w-full bg-gradient-to-r ${st.bar}`} />
                <div className="p-3.5 flex items-start gap-3">
                  <div className={`shrink-0 w-9 h-9 rounded-xl flex items-center justify-center ${st.iconWrap}`}>
                    <TIcon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    {t.title && <p className="text-xs font-bold tracking-wide text-white mb-0.5">{t.title}</p>}
                    <p className="text-xs leading-relaxed text-slate-300 whitespace-pre-line break-words">
                      {t.message}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissToast(t.id)}
                    className="shrink-0 p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                    aria-label="Fechar aviso"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Confirmação / Aviso CiberCosmos */}
      {modal && modalStyle && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm animate-in fade-in duration-150"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cc-dialog-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeModal(false);
          }}
        >
          <div className="relative w-full max-w-md overflow-hidden rounded-2xl bg-[#0b1224] border border-white/12 shadow-[0_25px_70px_-15px_rgba(0,0,0,0.85)] text-slate-100">
            <div className={`h-1 w-full bg-gradient-to-r ${modalStyle.bar}`} />

            <div className="p-6">
              <div className="flex items-start gap-4">
                <div className={`shrink-0 w-11 h-11 rounded-2xl flex items-center justify-center ${modalStyle.iconWrap}`}>
                  <ModalIcon className="w-5 h-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 id="cc-dialog-title" className="text-base font-bold text-white leading-snug">
                    {modal.title}
                  </h3>
                  <p className="mt-2 text-sm text-slate-300 leading-relaxed whitespace-pre-line">
                    {modal.message}
                  </p>
                  {modal.detail && (
                    <p className="mt-2 text-xs text-slate-400 bg-white/5 border border-white/10 rounded-xl px-3 py-2 leading-relaxed">
                      {modal.detail}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => closeModal(false)}
                  className="shrink-0 p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                  aria-label="Fechar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-6 flex items-center justify-end gap-2.5">
                {modal.mode === "confirm" && (
                  <button
                    type="button"
                    onClick={() => closeModal(false)}
                    className="px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-200 bg-slate-800/90 hover:bg-slate-700 border border-white/10 transition cursor-pointer"
                  >
                    {modal.cancelText}
                  </button>
                )}
                <button
                  ref={confirmBtnRef}
                  type="button"
                  onClick={() => closeModal(true)}
                  className={`px-4 py-2.5 rounded-xl text-sm font-bold transition cursor-pointer ${modalStyle.confirmBtn}`}
                >
                  {modal.confirmText}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </DialogContext.Provider>
  );
}

export function useDialog() {
  const ctx = useContext(DialogContext);
  if (!ctx) {
    throw new Error("useDialog deve ser usado dentro de DialogProvider");
  }
  return ctx;
}
