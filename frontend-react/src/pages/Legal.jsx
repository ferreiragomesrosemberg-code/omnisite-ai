import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, FileText, Lock, ShieldCheck } from "lucide-react";

export default function Legal() {
  const { pathname } = useLocation();
  const isPrivacy = pathname.includes("privacidade");

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200 flex flex-col justify-between">
      <header className="border-b border-slate-800 bg-slate-950/90 sticky top-0 z-30 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 via-teal-500 to-cyan-600 flex items-center justify-center">
              <svg viewBox="0 0 24 24" className="w-4 h-4 text-slate-950" fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
                <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />
                <ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(-24 12 12)" />
                <circle cx="19.2" cy="8.8" r="1.4" fill="currentColor" stroke="none" />
              </svg>
            </div>
            <span className="font-black text-white text-sm sm:text-base">CiberCosmos IA</span>
          </Link>

          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-300 hover:text-white px-3 py-1.5 rounded-xl border border-slate-800 hover:border-slate-600 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Voltar para o início
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
        <div className="flex flex-wrap gap-2">
          <Link
            to="/termos"
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 border transition ${
              !isPrivacy
                ? "bg-emerald-500 text-slate-950 border-emerald-400"
                : "bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600"
            }`}
          >
            <FileText className="w-4 h-4" /> Termos de Uso
          </Link>
          <Link
            to="/privacidade"
            className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 border transition ${
              isPrivacy
                ? "bg-emerald-500 text-slate-950 border-emerald-400"
                : "bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600"
            }`}
          >
            <Lock className="w-4 h-4" /> Política de Privacidade (LGPD)
          </Link>
        </div>

        {!isPrivacy ? (
          <article className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-10 space-y-6 text-sm leading-relaxed text-slate-300">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                Documento Oficial • CiberCosmos IA
              </span>
              <h1 className="text-2xl sm:text-3xl font-black text-white mt-1">Termos de Uso</h1>
              <p className="text-xs text-slate-500 mt-1">Última atualização: Dezembro de 2026</p>
            </div>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-white">1. Objeto da Plataforma</h2>
              <p>
                A <strong>CiberCosmos IA</strong> fornece uma plataforma em nuvem (Software como Serviço — SaaS)
                para criação de vitrines digitais, cardápios/catálogos online, painel de pedidos, impressão de
                comandas térmicas e atendimento automatizado com Inteligência Artificial no site e no WhatsApp.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-white">2. Período de Teste, Mensalidade e Cancelamento</h2>
              <p>
                Novas empresas podem usufruir de <strong>15 dias grátis</strong> de degustação, sem exigência de
                cartão de crédito. Após o período de teste, a continuidade ocorre mediante assinatura mensal fixa
                (sem cobrança de comissão percentual por pedido e sem multa de fidelidade).
              </p>
              <p>
                Em caso de não renovação no vencimento, o atendimento automático da IA e o recebimento de novos
                pedidos online são pausados automaticamente, <strong>mantendo preservados o cardápio e o histórico</strong>{" "}
                para reativação imediata após regularização.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-white">3. Responsabilidade das Empresas Clientes</h2>
              <p>
                Cada estabelecimento cadastrado é o único responsável pelas informações publicadas em sua vitrine
                (preços, cardápio, disponibilidade, prazos de entrega, taxas, chaves Pix, emissão fiscal, preparo e
                entrega dos produtos ou serviços), bem como pelo uso adequado de sua própria conta de WhatsApp.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-white">4. Disponibilidade e Integrações de Terceiros</h2>
              <p>
                Empregamos infraestrutura em nuvem com monitoramento contínuo e rotinas de contingência. Como a
                plataforma interage com serviços externos (como WhatsApp, provedores de IA, mapas e operadoras de
                internet), oscilações momentâneas desses serviços podem ocorrer sem caracterizar violação contratual.
              </p>
            </section>
          </article>
        ) : (
          <article className="bg-slate-900 border border-slate-800 rounded-3xl p-6 sm:p-10 space-y-6 text-sm leading-relaxed text-slate-300">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                Conformidade LGPD • Lei nº 13.709/2018
              </span>
              <h1 className="text-2xl sm:text-3xl font-black text-white mt-1">
                Política de Privacidade & Proteção de Dados
              </h1>
              <p className="text-xs text-slate-500 mt-1">Última atualização: Dezembro de 2026</p>
            </div>

            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              <p className="text-xs sm:text-sm text-emerald-200">
                <strong>Garantia Técnica de Privacidade Financeira:</strong> na CiberCosmos IA, os relatórios de
                faturamento e vendas são <strong>exclusivos do login da própria empresa</strong> — há bloqueio
                técnico no servidor impedindo até mesmo a administração da plataforma de visualizar o relatório
                financeiro das lojas clientes.
              </p>
            </div>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-white">1. Dados Coletados e Finalidade</h2>
              <p>
                Coletamos apenas os dados estritamente necessários para operação do atendimento e entrega:
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>
                  <strong>Consumidores finais:</strong> nome, número de WhatsApp, endereço/localização GPS e itens do
                  pedido, utilizados exclusivamente pela empresa escolhida para atendimento, entrega e conveniência de
                  recompra.
                </li>
                <li>
                  <strong>Empresas clientes e interessados:</strong> nome, nome do negócio, e-mail de acesso,
                  WhatsApp e dados públicos da vitrine.
                </li>
              </ul>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-white">2. Não Comercialização de Dados</h2>
              <p>
                A <strong>CiberCosmos IA nunca vende, aluga ou compartilha</strong> listas de clientes, números de
                WhatsApp ou informações comerciais de uma empresa com concorrentes ou terceiros para fins
                publicitários.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-white">3. Segurança e Isolamento Multi-Empresa</h2>
              <p>
                Todas as comunicações utilizam criptografia HTTPS, senhas protegidas por hash criptográfico,
                autenticação JWT e isolamento de acesso por empresa. Recursos de voz e GPS no navegador dependem
                sempre de autorização explícita do usuário no próprio aparelho.
              </p>
            </section>

            <section className="space-y-2">
              <h2 className="text-base font-extrabold text-white">4. Direitos do Titular (LGPD)</h2>
              <p>
                Qualquer titular pode solicitar confirmação, correção ou exclusão de seus dados pessoais diretamente
                junto à empresa onde realizou o pedido ou pelo canal de suporte da <strong>CiberCosmos IA</strong>.
              </p>
            </section>
          </article>
        )}
      </main>

      <footer className="border-t border-slate-800 py-6 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} <strong className="text-slate-300">CiberCosmos IA</strong> — Tecnologia & IA para
        Comércio Local
      </footer>
    </div>
  );
}
