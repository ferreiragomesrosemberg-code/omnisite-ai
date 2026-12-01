import os
import asyncio
from dotenv import load_dotenv

load_dotenv()

class AIService:
    def __init__(self):
        self.api_key = os.getenv("GEMINI_API_KEY", "")
        self.client = None
        
        if self.api_key:
            try:
                from google import genai
                self.client = genai.Client(api_key=self.api_key)
                print("✅ Cliente Google Gemini inicializado com sucesso!")
            except Exception as e:
                print(f"[Aviso] Falha ao iniciar cliente Gemini: {e}")
        else:
            print("[Aviso] GEMINI_API_KEY não encontrada no arquivo .env. Rodando em modo demonstração.")

    async def generate_reply(
        self,
        company_name: str,
        company_rules: str,
        user_message: str,
        history: list = None
    ) -> str:
        """Gera resposta com IA real baseada no contexto da empresa e no histórico recente."""
        
        history_text = ""
        if history:
            linhas = []
            for item in history[-8:]:
                autor = "Cliente" if item.sender == "user" else "Atendente"
                linhas.append(f"{autor}: {item.text}")
            history_text = "\nHISTÓRICO RECENTE DA CONVERSA:\n" + "\n".join(linhas)

        system_prompt = f"""
Você é o atendente virtual inteligente e prestativo da empresa '{company_name}'.
Seu objetivo é tirar dúvidas de clientes sobre produtos, serviços, horários e atendimento.

INFORMAÇÕES E REGRAS DA EMPRESA:
{company_rules}

REGRAS DE CONDUTA:
1. Responda em português com tom educado, acolhedor e compatível com a empresa.
2. Baseie-se apenas nas informações e regras acima.
3. Se perguntarem algo que não foi informado nas regras, oriente o cliente a chamar pelo WhatsApp ou telefone da empresa.
4. Seja conciso e direto ao ponto.
5. Se já houver mensagens no histórico abaixo, NÃO repita saudações como "Olá" ou "Seja bem-vindo"; continue a conversa naturalmente.
"""

        # Se houver cliente configurado com chave, usa a IA real
        if self.client:
            prompt_completo = f"{system_prompt}{history_text}\n\nNova mensagem do cliente: {user_message}\nResposta:"
            
            models_to_try = [
                "gemini-3.5-flash-lite",
                "gemini-3.1-flash-lite",
                "gemini-3.8-flash"
            ]
            
            for model_name in models_to_try:
                try:
                    response = await self.client.aio.models.generate_content(
                        model=model_name,
                        contents=prompt_completo,
                    )
                    if response and response.text:
                        return response.text.strip()
                except Exception as err:
                    print(f"[Aviso] Modelo {model_name} ocupado: {err}. Tentando o próximo...")
                    continue

            return "Nosso atendente virtual está com alta demanda momentânea. Por favor, tente novamente em alguns segundos ou chame no nosso WhatsApp!"

        # Fallback de demonstração
        return (
            f"[Modo Demonstração] Olá! Sou o atendente da {company_name}. "
            f"Recebi sua pergunta: \"{user_message}\". "
            "Configure sua GEMINI_API_KEY no arquivo .env para respostas da IA real!"
        )

# Instância exportada para as rotas usarem
ai_service = AIService()