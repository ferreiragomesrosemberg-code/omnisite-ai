from datetime import datetime
from pydantic import BaseModel
from typing import Dict, List, Optional

class DayHoursSchema(BaseModel):
    enabled: bool = True
    open: str = "18:00"
    close: str = "22:40"

class ServiceOptionSchema(BaseModel):
    name: str
    price: str = ""
    description: str = ""

class DeliveryZoneSchema(BaseModel):
    name: str
    fee: str = ""

class CouponSchema(BaseModel):
    code: str
    discount_type: str = "percent"  # percent, fixed
    value: float = 0.0
    min_order: float = 0.0
    is_active: bool = True

class PromotionSchema(BaseModel):
    badge: str = "Promoção"
    title: str
    description: str = ""
    original_price: str = ""
    price: str = ""
    image_url: str = ""
    is_active: bool = True

class TeamMemberSchema(BaseModel):
    name: str
    specialty: str = ""
    registration: str = ""  # CRM, CRO, CRP, etc.
    schedule_note: str = ""  # ex: Ter e Qui • 08h às 17h
    bio: str = ""
    photo_url: str = ""
    is_active: bool = True

class CouponValidateRequest(BaseModel):
    code: str
    subtotal: float = 0.0

class CouponValidateResponse(BaseModel):
    valid: bool
    code: str = ""
    discount_type: str = "percent"
    value: float = 0.0
    discount_amount: float = 0.0
    message: str = ""

class ServiceSchema(BaseModel):
    id: int
    title: str
    category: str = ""
    description: str
    price: str = ""
    options: List[ServiceOptionSchema] = []
    image_url: str = ""
    is_available: bool = True

    class Config:
        from_attributes = True

class CompanySchema(BaseModel):
    id: int
    slug: str
    name: str
    tagline: str
    business_type: str = "delivery"
    primary_color: str
    font_family: str = "sans"
    theme_mode: str = "light"
    layout_style: str = "classic"
    section_title: str = "Nossos Produtos & Serviços"
    menu_note: str = ""
    logo_url: str = ""
    banner_url: str = ""
    video_url: str = ""
    tv_ticker_text: str = ""
    ai_avatar_name: str = ""
    ai_avatar_url: str = ""
    ai_avatar_video_url: str = ""
    email: str
    phone: str
    address: str
    hours: str
    instagram_url: str = ""
    maps_url: str = ""
    order_channel: str = "both"
    pix_key: str = ""
    require_prepaid_pix_web: bool = False
    web_order_security_mode: str = "none"
    is_open: bool = True
    closed_message: str = ""
    auto_hours_enabled: bool = False
    auto_hours_timezone: str = "America/Cuiaba"
    auto_hours_schedule: Dict[str, DayHoursSchema] = {}
    effective_is_open: bool = True
    auto_hours_status_note: str = ""
    delivery_fee_mode: str = "none"
    delivery_fee_fixed: str = ""
    delivery_zones: List[DeliveryZoneSchema] = []
    delivery_time_estimate: str = ""
    delivery_time_default: str = ""
    effective_delivery_time: str = ""
    subscription_status: str = "active"
    subscription_expires_at: Optional[datetime] = None
    is_subscription_blocked: bool = False
    subscription_days_left: Optional[int] = None
    has_active_coupons: bool = False
    promotions: List[PromotionSchema] = []
    booking_slot_minutes: int = 30
    insurance_plans: str = ""
    team_members: List[TeamMemberSchema] = []
    services: List[ServiceSchema] = []

    class Config:
        from_attributes = True

class CompanyAdminSchema(CompanySchema):
    ai_prompt_context: str = ""
    coupons: List[CouponSchema] = []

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
    options: List[ServiceOptionSchema] = []
    image_url: str = ""
    is_available: bool = True

class CompanyCreate(BaseModel):
    slug: str
    name: str
    tagline: str = ""
    business_type: str = "delivery"
    primary_color: str = "blue"
    font_family: str = "sans"
    theme_mode: str = "light"
    layout_style: str = "classic"
    section_title: str = "Nossos Produtos & Serviços"
    menu_note: str = ""
    logo_url: str = ""
    banner_url: str = ""
    video_url: str = ""
    tv_ticker_text: str = ""
    ai_avatar_name: str = ""
    ai_avatar_url: str = ""
    ai_avatar_video_url: str = ""
    email: str = ""
    phone: str = ""
    address: str = ""
    hours: str = ""
    instagram_url: str = ""
    maps_url: str = ""
    order_channel: str = "both"
    pix_key: str = ""
    require_prepaid_pix_web: bool = False
    web_order_security_mode: str = "none"
    is_open: bool = True
    closed_message: str = ""
    auto_hours_enabled: bool = False
    auto_hours_timezone: str = "America/Cuiaba"
    auto_hours_schedule: Dict[str, DayHoursSchema] = {}
    delivery_fee_mode: str = "none"
    delivery_fee_fixed: str = ""
    delivery_zones: List[DeliveryZoneSchema] = []
    delivery_time_estimate: str = ""
    delivery_time_default: str = ""
    coupons: List[CouponSchema] = []
    promotions: List[PromotionSchema] = []
    booking_slot_minutes: int = 30
    insurance_plans: str = ""
    team_members: List[TeamMemberSchema] = []
    ai_prompt_context: str = ""
    services: List[ServiceCreate] = []

class CompanyUpdate(BaseModel):
    name: Optional[str] = None
    tagline: Optional[str] = None
    business_type: Optional[str] = None
    primary_color: Optional[str] = None
    font_family: Optional[str] = None
    theme_mode: Optional[str] = None
    layout_style: Optional[str] = None
    section_title: Optional[str] = None
    menu_note: Optional[str] = None
    logo_url: Optional[str] = None
    banner_url: Optional[str] = None
    video_url: Optional[str] = None
    tv_ticker_text: Optional[str] = None
    ai_avatar_name: Optional[str] = None
    ai_avatar_url: Optional[str] = None
    ai_avatar_video_url: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    address: Optional[str] = None
    hours: Optional[str] = None
    instagram_url: Optional[str] = None
    maps_url: Optional[str] = None
    order_channel: Optional[str] = None
    pix_key: Optional[str] = None
    require_prepaid_pix_web: Optional[bool] = None
    web_order_security_mode: Optional[str] = None
    is_open: Optional[bool] = None
    closed_message: Optional[str] = None
    auto_hours_enabled: Optional[bool] = None
    auto_hours_timezone: Optional[str] = None
    auto_hours_schedule: Optional[Dict[str, DayHoursSchema]] = None
    delivery_fee_mode: Optional[str] = None
    delivery_fee_fixed: Optional[str] = None
    delivery_zones: Optional[List[DeliveryZoneSchema]] = None
    delivery_time_estimate: Optional[str] = None
    delivery_time_default: Optional[str] = None
    coupons: Optional[List[CouponSchema]] = None
    promotions: Optional[List[PromotionSchema]] = None
    booking_slot_minutes: Optional[int] = None
    insurance_plans: Optional[str] = None
    team_members: Optional[List[TeamMemberSchema]] = None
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
    customer_phone: str = ""
    source: str = "web"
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
    customer_phone: str = ""
    source: str = "web"
    delivery_type: str
    address: str
    payment_method: str
    items_text: str
    total_display: str
    status: str
    security_note: str = ""
    created_at: datetime

    class Config:
        from_attributes = True


class WhatsAppConfigOut(BaseModel):
    whatsapp_enabled: bool = False
    whatsapp_provider: str = "simulator"
    whatsapp_instance: str = ""
    whatsapp_instance_2: str = ""
    whatsapp_evolution_url: str = ""
    whatsapp_evolution_key: str = ""
    whatsapp_phone_number_id: str = ""
    whatsapp_access_token: str = ""
    whatsapp_verify_token: str = ""
    whatsapp_pause_minutes: int = 30
    whatsapp_audio_reply_mode: str = "never"
    whatsapp_call_auto_reply: str = ""
    evolution_webhook_path: str = ""
    cloud_webhook_path: str = ""


class WhatsAppConfigUpdate(BaseModel):
    whatsapp_enabled: Optional[bool] = None
    whatsapp_provider: Optional[str] = None
    whatsapp_instance: Optional[str] = None
    whatsapp_instance_2: Optional[str] = None
    whatsapp_evolution_url: Optional[str] = None
    whatsapp_evolution_key: Optional[str] = None
    whatsapp_phone_number_id: Optional[str] = None
    whatsapp_access_token: Optional[str] = None
    whatsapp_verify_token: Optional[str] = None
    whatsapp_pause_minutes: Optional[int] = None
    whatsapp_audio_reply_mode: Optional[str] = None
    whatsapp_call_auto_reply: Optional[str] = None


class WhatsAppMessageOut(BaseModel):
    id: int
    sender: str
    message_type: str
    text: str
    created_at: datetime

    class Config:
        from_attributes = True


class WhatsAppConversationOut(BaseModel):
    id: int
    company_id: int
    customer_phone: str
    customer_name: str
    is_ai_paused: bool = False
    ai_paused_until: Optional[datetime] = None
    updated_at: datetime
    last_message: str = ""
    message_count: int = 0


class WhatsAppSimulateRequest(BaseModel):
    customer_phone: str = "5565999990000"
    customer_name: str = "Cliente Teste"
    message: str = ""
    event_type: str = "text"  # text, call, location
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class WhatsAppPauseRequest(BaseModel):
    paused: bool
    minutes: Optional[int] = None


class WhatsAppManualReplyRequest(BaseModel):
    text: str


# --- Schemas de Leads / Interessados (Landing Page CiberCosmos IA) ---
class LeadCreate(BaseModel):
    name: str
    business_name: str
    whatsapp: str
    city: str = ""
    segment: str = "Delivery / Alimentação"
    notes: str = ""


class LeadStatusUpdate(BaseModel):
    status: str  # novo, em_contato, cliente, descartado


class LeadOut(BaseModel):
    id: int
    name: str
    business_name: str
    whatsapp: str
    city: str
    segment: str
    notes: str
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


# --- Schemas de Agendamentos / Clínica ---
class AppointmentCreate(BaseModel):
    patient_name: str
    patient_phone: str = ""
    service_title: str
    professional_name: str = ""
    appointment_date: str  # YYYY-MM-DD
    appointment_time: str  # HH:MM
    insurance_plan: str = "Particular"
    notes: str = ""
    attachment_url: str = ""
    source: str = "web"


class AppointmentStatusUpdate(BaseModel):
    status: str  # agendado, confirmado, em_atendimento, concluido, cancelado


class AppointmentOut(BaseModel):
    id: int
    company_id: int
    patient_name: str
    patient_phone: str = ""
    service_title: str
    professional_name: str = ""
    appointment_date: str
    appointment_time: str
    insurance_plan: str = "Particular"
    notes: str = ""
    attachment_url: str = ""
    source: str = "web"
    status: str
    created_at: datetime

    class Config:
        from_attributes = True


class SubscriptionActionRequest(BaseModel):
    action: str  # trial_15, add_30, set_unlimited, suspend
