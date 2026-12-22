import { Plus, Minus, ShoppingCart, CalendarDays } from "lucide-react";
import { parsePrice, formatBRL, formatDisplayPrice } from "./CartDrawer";

function getStartingPriceBadge(service) {
  if (service.price) return formatDisplayPrice(service.price);
  const opts = service.options || [];
  if (!opts.length) return "";
  const numericPrices = opts
    .map((o) => parsePrice(o.price))
    .filter((v) => v > 0);
  if (!numericPrices.length) return "";
  const minVal = Math.min(...numericPrices);
  return `A partir de ${formatBRL(minVal)}`;
}

export default function ServiceCard({
  service,
  badgeClass,
  themeBg,
  themeBgStyle = {},
  themeBadgeStyle = {},
  qty = 0,
  cart = [],
  storeClosed = false,
  isClinic = false,
  layoutMode = "classic",
  onBook = null,
  onUpdateQty,
}) {
  const isAvailable = service.is_available !== false;
  const canOrder = isAvailable && (!storeClosed || isClinic);
  const options = Array.isArray(service.options)
    ? service.options.filter((o) => o && o.name && o.name.trim())
    : [];
  const hasOptions = options.length > 0;
  const priceBadge = hasOptions ? getStartingPriceBadge(service) : formatDisplayPrice(service.price);
  const isHorizontal = layoutMode === "horizontal" || layoutMode === "compact";
  const isCompact = layoutMode === "compact";
  const isEditorial = layoutMode === "editorial";

  function buildOptionCartItem(opt) {
    return {
      id: `${service.id}::${opt.name}`,
      serviceId: service.id,
      title: `${service.title} (${opt.name})`,
      price: opt.price || service.price || "",
    };
  }

  function getOptionQty(opt) {
    const entry = cart.find((i) => i.id === `${service.id}::${opt.name}`);
    return entry ? entry.qty : 0;
  }

  return (
    <div
      className={`bg-white ${
        isEditorial ? "rounded-3xl" : "rounded-2xl"
      } border border-slate-200 shadow-sm transition overflow-hidden flex flex-col justify-between ${
        isAvailable ? "hover:shadow-md" : "opacity-75"
      }`}
    >
      {isHorizontal ? (
        <div className={`${isCompact ? "p-4 pb-3" : "p-5 pb-3.5"} flex items-start justify-between gap-3.5`}>
          <div className="min-w-0 flex-1">
            <div className="flex items-start flex-wrap gap-2 mb-1">
              <h3 className={`${isCompact ? "text-base" : "text-lg"} font-bold text-slate-900 leading-snug`}>
                {service.title}
              </h3>
              {!isAvailable && (
                <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">
                  Esgotado
                </span>
              )}
            </div>
            {service.description && (
              <p
                className={`${
                  isCompact ? "text-xs line-clamp-2" : "text-xs sm:text-sm line-clamp-3"
                } text-slate-600 leading-relaxed mb-2`}
              >
                {service.description}
              </p>
            )}
            {priceBadge && (
              <span
                style={themeBadgeStyle}
                className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-extrabold ${badgeClass}`}
              >
                {priceBadge}
              </span>
            )}
          </div>
          {service.image_url && (
            <img
              src={service.image_url}
              alt={service.title}
              className={`${
                isCompact ? "w-20 h-20 sm:w-24 sm:h-24" : "w-24 h-24 sm:w-28 sm:h-28"
              } rounded-xl object-cover border border-slate-200 shrink-0 ${!isAvailable ? "grayscale" : ""}`}
            />
          )}
        </div>
      ) : (
        <div>
          <div className="relative">
            {service.image_url && (
              <img
                src={service.image_url}
                alt={service.title}
                className={`w-full ${
                  isEditorial ? "h-56 sm:h-64" : "h-48"
                } object-cover border-b border-slate-100 ${!isAvailable ? "grayscale" : ""}`}
              />
            )}
            {!isAvailable && (
              <span className="absolute top-3 right-3 px-3 py-1 rounded-full bg-rose-600 text-white text-xs font-extrabold shadow">
                Esgotado
              </span>
            )}
          </div>
          <div className={isEditorial ? "p-6 sm:p-7 pb-4" : "p-6 pb-4"}>
            <div className="flex items-start justify-between gap-2 mb-2">
              <h3 className={`${isEditorial ? "text-xl" : "text-lg"} font-bold text-slate-900`}>
                {service.title}
              </h3>
              {priceBadge && (
                <span
                  style={themeBadgeStyle}
                  className={`inline-block shrink-0 px-3 py-1 rounded-full text-xs font-extrabold ${badgeClass}`}
                >
                  {priceBadge}
                </span>
              )}
            </div>
            {service.description && (
              <p className="text-sm text-slate-600 leading-relaxed">{service.description}</p>
            )}
          </div>
        </div>
      )}

      <div className={isCompact ? "px-4 pb-4" : isHorizontal ? "px-5 pb-5" : isEditorial ? "px-6 sm:px-7 pb-6" : "px-6 pb-6"}>
        {hasOptions ? (
          <div className="space-y-2">
            {options.map((opt) => {
              const optQty = getOptionQty(opt);
              const cartItem = buildOptionCartItem(opt);
              return (
                <div
                  key={opt.name}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200/80"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold text-slate-900">{opt.name}</span>
                      {opt.price && (
                        <span className="text-xs font-extrabold text-slate-700">{formatDisplayPrice(opt.price)}</span>
                      )}
                    </div>
                    {opt.description && (
                      <p className="text-[11px] text-slate-500 leading-snug mt-0.5">{opt.description}</p>
                    )}
                  </div>

                  {canOrder && (
                    <div className="shrink-0">
                      {isClinic && onBook ? (
                        <button
                          type="button"
                          onClick={() => onBook(`${service.title} (${opt.name})`)}
                          style={themeBgStyle}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg ${themeBg} hover:opacity-90 text-white text-xs font-bold transition cursor-pointer`}
                        >
                          <CalendarDays className="w-3.5 h-3.5" /> Agendar
                        </button>
                      ) : optQty === 0 ? (
                        <button
                          type="button"
                          onClick={() => onUpdateQty(cartItem, 1)}
                          style={themeBgStyle}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg ${themeBg} hover:opacity-90 text-white text-xs font-bold transition cursor-pointer`}
                        >
                          <Plus className="w-3.5 h-3.5" /> Pedir
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5 bg-white rounded-lg p-1 border border-slate-200 shadow-xs">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(cartItem, optQty - 1)}
                            className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="text-xs font-extrabold text-slate-900 w-5 text-center">
                            {optQty}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(cartItem, optQty + 1)}
                            className="w-6 h-6 rounded-md bg-slate-100 hover:bg-slate-200 flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            {!canOrder && (
              <button
                type="button"
                disabled
                className="w-full py-2.5 rounded-xl bg-slate-200 text-slate-500 text-xs font-bold cursor-not-allowed mt-2"
              >
                {!isAvailable ? "Indisponível no momento" : "Loja fechada no momento"}
              </button>
            )}
          </div>
        ) : !canOrder ? (
          <button
            type="button"
            disabled
            className="w-full py-2.5 rounded-xl bg-slate-200 text-slate-500 text-xs font-bold cursor-not-allowed"
          >
            {!isAvailable ? "Indisponível no momento" : "Loja fechada no momento"}
          </button>
        ) : isClinic && onBook ? (
          <button
            type="button"
            onClick={() => onBook(service.title)}
            style={themeBgStyle}
            className={`inline-flex items-center justify-center gap-2 w-full py-2.5 rounded-xl ${themeBg} hover:opacity-90 text-white text-xs font-bold transition cursor-pointer`}
          >
            <CalendarDays className="w-4 h-4" />
            Agendar Horário
          </button>
        ) : qty === 0 ? (
          <button
            type="button"
            onClick={() => onUpdateQty(service, 1)}
            style={themeBgStyle}
            className={`inline-flex items-center justify-center gap-2 w-full py-2.5 rounded-xl ${themeBg} hover:opacity-90 text-white text-xs font-bold transition cursor-pointer`}
          >
            <ShoppingCart className="w-4 h-4" />
            Adicionar ao Pedido
          </button>
        ) : (
          <div className="flex items-center justify-between bg-slate-100 rounded-xl p-1.5 border border-slate-200">
            <button
              type="button"
              onClick={() => onUpdateQty(service, qty - 1)}
              className="w-8 h-8 rounded-lg bg-white shadow-xs flex items-center justify-center hover:bg-slate-50 cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="text-sm font-extrabold text-slate-900">{qty} no pedido</span>
            <button
              type="button"
              onClick={() => onUpdateQty(service, qty + 1)}
              className="w-8 h-8 rounded-lg bg-white shadow-xs flex items-center justify-center hover:bg-slate-50 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
