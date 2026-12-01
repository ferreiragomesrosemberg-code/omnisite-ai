import { MessageCircle } from "lucide-react";

export default function ServiceCard({ service, phone, badgeClass }) {
  // Remove tudo que não for número do telefone para montar o link wa.me
  const cleanPhone = (phone || "").replace(/\D/g, "");
  const whatsappUrl = cleanPhone
    ? `https://wa.me/55${cleanPhone}?text=${encodeURIComponent(`Olá! Tenho interesse em: ${service.title}`)}`
    : null;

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

      {whatsappUrl && (
        <div className="px-6 pb-6">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
          >
            <MessageCircle className="w-4 h-4" />
            Pedir / Consultar
          </a>
        </div>
      )}
    </div>
  );
}