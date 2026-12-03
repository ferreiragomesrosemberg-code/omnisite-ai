from datetime import datetime
from pydantic import BaseModel
from typing import List, Optional

class ServiceSchema(BaseModel):
    id: int
    title: str
    category: str = ""
    description: str
    price: str = ""
    image_url: str = ""
    is_available: bool = True

    class Config:
        from_attributes = True

class CompanySchema(BaseModel):
    id: int
    slug: str
    name: str
    tagline: str
    primary_color: str
    font_family: str = "sans"
    section_title: str = "Nossos Produtos & Serviços"
    logo_url: str = ""
    banner_url: str = ""
    video_url: str = ""
    email: str
    phone: str
    address: str
    hours: str
    instagram_url: str = ""
    maps_url: str = ""
    order_channel: str = "both"
    services: List[ServiceSchema] = []

    class Config:
        from_attributes = True

class CompanyAdminSchema(CompanySchema):
    ai_prompt_context: str = ""

class ChatHistoryItem(BaseModel):
    sender: str
    text: str

class ChatRequest(BaseModel):
    message: str
    history: List[ChatHistoryItem] = []
    cart_summary: str = ""

class ChatResponse(BaseModel):
    reply: str

class ServiceCreate(BaseModel):
    title: str
    category: str = ""
    description: str = ""
    price: str = ""
    image_url: str = ""
    is_available: bool = True

class CompanyCreate(BaseModel):
    slug: str
    name: str
    tagline: str = ""
    primary_color: str = "blue"
    font_family: str = "sans"
    section_title: str = "Nossos Produtos & Serviços"
    logo_url: str = ""
    banner_url: str = ""
    video_url: str = ""
    email: str = ""
    phone: str = ""
    address: str = ""
    hours: str = ""
    instagram_url: str = ""
    maps_url: str = ""
    order_channel: str = "both"
    ai_prompt_context: str = ""
    services: List[ServiceCreate] = []

class CompanyUpdate(BaseModel):
    name: Optional[str] = None
    tagline: Optional[str] = None
    primary_color: Optional[str] = None
    font_family: Optional[str] = None
    section_title: Optional[str] = None
    logo_url: Optional[str] = None
    banner_url: Optional[str] = None
    video_url: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    hours: Optional[str] = None
    instagram_url: Optional[str] = None
    maps_url: Optional[str] = None
    order_channel: Optional[str] = None
    ai_prompt_context: Optional[str] = None
    services: Optional[List[ServiceCreate]] = None

class UserCreate(BaseModel):
    email: str
    password: str
    role: str = "owner"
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

class OrderCreate(BaseModel):
    customer_name: str
    delivery_type: str = "Entrega"
    address: str = ""
    payment_method: str = "Pix"
    items_text: str
    total_display: str = ""

class OrderStatusUpdate(BaseModel):
    status: str

class OrderOut(BaseModel):
    id: int
    company_id: int
    customer_name: str
    delivery_type: str
    address: str
    payment_method: str
    items_text: str
    total_display: str
    status: str
    created_at: datetime

    class Config:
        from_attributes = True
