from pydantic import BaseModel
from typing import List

# Formato de saída de um Serviço
class ServiceSchema(BaseModel):
    id: int
    title: str
    description: str

    class Config:
        from_attributes = True

# Formato de saída de uma Empresa completa (com lista de serviços inclusa)
class CompanySchema(BaseModel):
    id: int
    slug: str
    name: str
    tagline: str
    primary_color: str
    email: str
    phone: str
    address: str
    hours: str
    services: List[ServiceSchema] = []

    class Config:
        from_attributes = True

# Formato da mensagem que o visitante do site envia no chat
class ChatRequest(BaseModel):
    message: str

# Formato da resposta que o atendente de IA devolve
class ChatResponse(BaseModel):
    reply: str

# Adicione isso no final de app/schemas.py:

class ServiceCreate(BaseModel):
    title: str
    description: str

class CompanyCreate(BaseModel):
    slug: str
    name: str
    tagline: str = ""
    primary_color: str = "blue"
    email: str = ""
    phone: str = ""
    address: str = ""
    hours: str = ""
    ai_prompt_context: str = ""
    services: List[ServiceCreate] = []
    