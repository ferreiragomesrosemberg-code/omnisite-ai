import { Plus, Minus, ShoppingCart } from "lucide-react";

export default function ServiceCard({ service, badgeClass, themeBg, qty = 0, onUpdateQty }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm hover:shadow-md transition overflow-hidden flex flex-col justify-between">
      <div>
        {service.image_url && (
          <img
            src={service.image_url}
            alt={service.title}
            className="w-full h-48 object-cover border-b border-slate-100"
          />
        )}
        <div className="p-6">
          <div className="flex items-start justify-between gap-2 mb-2">
            <h3 className="text-lg font-bold text-slate-900">{service.title}</h3>
            {service.price && (
              <span className={`inline-block shrink-0 px-3 py-1 rounded-full text-xs font-extrabold ${badgeClass}`}>
                {service.price}
              </span>
            )}
          </div>
          {service.description && (
            <p className="text-sm text-slate-600 leading-relaxed">{service.description}</p>
          )}
        </div>
      </div>

      <div className="px-6 pb-6">
        {qty === 0 ? (
          <button
            type="button"
            onClick={() => onUpdateQty(service, 1)}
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
