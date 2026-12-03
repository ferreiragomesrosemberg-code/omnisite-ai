import { useState, useEffect, useRef } from "react";
import { Bot, Send, X, Headphones } from "lucide-react";
import { sendChatMessage } from "../services/api";

export default function ChatWidget({ slug, companyName, themeBg, themeBgStyle = {}, cartSummary = "" }) {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [messages, setMessages] = useState([]);
  const bottomRef = useRef(null);

  // Sempre que trocar de empresa, reinicia a mensagem de boas-vindas
  useEffect(() => {
    setMessages([
      {
        sender: "bot",
        text: `Olá! Sou o atendente virtual da ${companyName}. Como posso te ajudar hoje?`,
      },
    ]);
  }, [slug, companyName]);

  // Rola o chat automaticamente para a última mensagem
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isOpen]);

  async function handleSend(e) {
    e.preventDefault();
    const text = input.trim();
    if (!text || !slug || isLoading) return;

    const recentHistory = messages.slice(-8);
    setMessages((prev) => [...prev, { sender: "user", text }]);
    setInput("");
    setIsLoading(true);

    try {
      const data = await sendChatMessage(slug, text, recentHistory, cartSummary);
      setMessages((prev) => [...prev, { sender: "bot", text: data.reply }]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { sender: "bot", text: err.message || "Desculpe, não consegui conectar ao atendente agora." },
      ]);
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="fixed bottom-6 right-6 z-50">
      {/* Botão flutuante */}
      <button
        onClick={() => setIsOpen((prev) => !prev)}
        style={themeBgStyle}
        className={`w-14 h-14 ${themeBg} text-white rounded-full flex items-center justify-center shadow-2xl hover:scale-105 transition cursor-pointer`}
      >
        <Bot className="w-7 h-7" />
      </button>

      {/* Janela do Chat */}
      {isOpen && (
        <div className="fixed bottom-24 right-6 w-96 max-w-[calc(100vw-3rem)] h-[500px] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
          <div style={themeBgStyle} className={`${themeBg} text-white p-4 flex items-center justify-between`}>
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
                <Headphones className="w-4 h-4" />
              </div>
              <div>
                <h4 className="font-bold text-sm">Atendente: {companyName}</h4>
                <span className="text-xs text-white/80 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-300 inline-block animate-ping" />
                  Online com Gemini
                </span>
              </div>
            </div>
            <button onClick={() => setIsOpen(false)} className="text-white/80 hover:text-white">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex-1 p-4 overflow-y-auto space-y-3 bg-slate-50 text-sm">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                style={msg.sender === "user" ? themeBgStyle : undefined}
                className={
                  msg.sender === "user"
                    ? `${themeBg} text-white p-3 rounded-xl rounded-tr-none ml-auto max-w-[85%] shadow-sm`
                    : "bg-white border border-slate-200 p-3 rounded-xl rounded-tl-none text-slate-700 max-w-[85%] shadow-sm whitespace-pre-line"
                }
              >
                {msg.text}
              </div>
            ))}
            {isLoading && (
              <div className="bg-white border border-slate-200 p-3 rounded-xl rounded-tl-none text-slate-500 max-w-[85%] shadow-sm italic">
                Pensando...
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={handleSend} className="p-3 bg-white border-t border-slate-200 flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Pergunte sobre preços, horários..."
              required
              className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-slate-400 outline-none"
            />
            <button
              type="submit"
              disabled={isLoading}
              style={themeBgStyle}
              className={`${themeBg} text-white px-4 py-2 rounded-lg text-sm font-semibold hover:opacity-90 transition disabled:opacity-50`}
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
}