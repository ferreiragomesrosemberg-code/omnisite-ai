import os
from dotenv import load_dotenv

load_dotenv()

class AIService:
    def __init__(self):
        self.api_key = os.getenv("GEMINI_API_KEY", "")
        self.client = None
        
        # Se houver chave configurada, inicializa o cliente da Google
        if self.api_key:
            try:
                from google import genai
                self.client = genai.Client(api_key=self.api_key)
            except Exception as e:
                print(f"[Aviso] Falha ao iniciar cliente Gemini: {e}")

    async def generate_reply(self, company_name: str, company_rules: str, user_message: str) -> str:
        """Gera resposta assíncrona da IA com base nas regras exclusivas da empresa."""
        
        # 1. Montamos o Prompt do Sistema com a identidade da empresa
        system_prompt = f"""
Você é o atendente virtual inteligente da empresa '{company_name}'.
Seu objetivo é atender os clientes de forma educada, prestativa e objetiva.

REGRAS DE ATENDIMENTO E INFORMAÇÕES DA EMPRESA:
{company_rules}

INSTRUÇÕES IMPORTANTES:
- Siga estritamente as regras e o tom de voz da empresa acima.
- Se o cliente perguntar algo que não está nas regras ou que você não saiba, recomende gentilmente que ele entre em contato diretamente pelo telefone ou WhatsApp da empresa.
- Não invente preços ou prazos não especificados.
"""

        # 2. Se temos o cliente Gemini configurado, chamamos a IA
        if self.client:
            try:
                full_prompt = f"{system_prompt}\n\nMensagem do cliente: {user_message}\nResposta:"
                # Chamada assíncrona para a API do Gemini
                response = await self.client.aio.models.generate_content(
                    model="gemini-2.5-flash",
                    contents=full_prompt,
                )
                if response and response.text:
                    return response.text.strip()
            except Exception as err:
                return f"Desculpe, tive uma instabilidade momentânea ({err}). Por favor, tente novamente ou use nosso WhatsApp!"

        # 3. Resposta de Demonstração (Fallback quando não há chave no .env)
        return (
            f"Olá! Sou o atendente virtual da {company_name}. "
            f"Recebi sua pergunta: \"{user_message}\". "
            "(Modo Demonstração: configure sua GEMINI_API_KEY no arquivo .env para respostas da IA real!)"
        )

# Instância única do serviço para ser usada nas rotas
ai_service = AIService()