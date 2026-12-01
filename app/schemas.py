from pydantic import BaseModel
from typing import List, Optional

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

# Schemas para o CRUD de Usuários
class UserCreate(BaseModel):
    email: str
    password: str
    role: str = "owner"  # "admin" (Você) ou "owner" (Dono da empresa)
    company_id: Optional[int] = None

class UserUpdate(BaseModel):
    email: Optional[str] = None
    password: Optional[str] = None
    role: Optional[str] = None
    company_id: Optional[int] = None
    is_active: Optional[bool] = None

class UserOut(BaseModel):
    id: int
    email: str
    role: str
    company_id: Optional[int] = None
    is_active: bool

    class Config:
        from_attributes = True

class CompanyUpdate(BaseModel):
    name: Optional[str] = None
    tagline: Optional[str] = None
    primary_color: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    hours: Optional[str] = None
    ai_prompt_context: Optional[str] = None
    services: Optional[List[ServiceCreate]] = None