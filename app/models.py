from datetime import datetime, timezone
import json
import math
from sqlalchemy import Column, Integer, String, Text, ForeignKey, Boolean, DateTime
from sqlalchemy.orm import relationship
from app.database import Base

class Company(Base):
    __tablename__ = "companies"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(50), unique=True, index=True, nullable=False)
    name = Column(String(100), nullable=False)
    tagline = Column(String(200), default="")

    # Personalização Visual
    primary_color = Column(String(20), default="blue")
    font_family = Column(String(30), default="sans")
    theme_mode = Column(String(20), default="light")  # light, dark
    section_title = Column(String(60), default="Nossos Produtos & Serviços")
    menu_note = Column(Text, default="")
    logo_url = Column(String(300), default="")
    banner_url = Column(String(300), default="")
    video_url = Column(String(300), default="")

    # Contatos
    email = Column(String(100), default="")
    phone = Column(String(50), default="")
    address = Column(String(200), default="")
    hours = Column(String(100), default="")
    instagram_url = Column(String(300), default="")
    maps_url = Column(String(300), default="")
    order_channel = Column(String(20), default="both")  # both, live, whatsapp
    pix_key = Column(String(150), default="")
    require_prepaid_pix_web = Column(Boolean, default=False)
    is_open = Column(Boolean, default=True)
    closed_message = Column(String(250), default="")
    delivery_fee_mode = Column(String(20), default="none")  # none, fixed, neighborhood
    delivery_fee_fixed = Column(String(40), default="")
    delivery_zones_json = Column(Text, default="[]")
    delivery_time_estimate = Column(String(40), default="")  # "", "auto", "20 a 40 min", ...
    delivery_time_default = Column(String(60), default="")   # ex: "20 a 120 min" (usado quando controle de fluxo está desativado)
    effective_delivery_time: str = ""

    # Controle de Assinatura / Trial 15 dias (gerenciado somente pelo Super-Admin)
    subscription_status = Column(String(20), default="active")  # trial, active, suspended
    subscription_expires_at = Column(DateTime(timezone=True), nullable=True)
    coupons_json = Column(Text, default="[]")
    promotions_json = Column(Text, default="[]")
    ai_prompt_context = Column(Text, default="")

    # Integração WhatsApp Multi-tenant (por empresa)
    whatsapp_enabled = Column(Boolean, default=False)
    whatsapp_provider = Column(String(20), default="simulator")  # simulator, evolution, cloud_api
    whatsapp_instance = Column(String(100), default="")
    whatsapp_evolution_url = Column(String(300), default="")
    whatsapp_evolution_key = Column(String(200), default="")
    whatsapp_phone_number_id = Column(String(100), default="")
    whatsapp_access_token = Column(Text, default="")
    whatsapp_verify_token = Column(String(100), default="")
    whatsapp_pause_minutes = Column(Integer, default=30)
    whatsapp_audio_reply_mode = Column(String(20), default="never")  # never, when_audio, always
    whatsapp_call_auto_reply = Column(
        String(300),
        default="Olá! Não atendemos ligações por aqui, mas pode mandar um áudio ou texto que eu anoto seu pedido em segundos!"
    )

    services = relationship(
        "Service",
        back_populates="company",
        cascade="all, delete-orphan",
        lazy="selectin"
    )

    @property
    def delivery_zones(self):
        if not self.delivery_zones_json:
            return []
        try:
            data = json.loads(self.delivery_zones_json)
            return data if isinstance(data, list) else []
        except (TypeError, ValueError):
            return []

    @property
    def coupons(self):
        if not self.coupons_json:
            return []
        try:
            data = json.loads(self.coupons_json)
            return data if isinstance(data, list) else []
        except (TypeError, ValueError):
            return []

    @property
    def has_active_coupons(self) -> bool:
        return any(
            isinstance(c, dict) and c.get("code") and c.get("is_active", True)
            for c in self.coupons
        )

    @property
    def promotions(self):
        if not self.promotions_json:
            return []
        try:
            data = json.loads(self.promotions_json)
            return data if isinstance(data, list) else []
        except (TypeError, ValueError):
            return []

    @property
    def is_subscription_blocked(self) -> bool:
        status_val = (self.subscription_status or "active").strip().lower()
        if status_val == "suspended":
            return True
        if self.subscription_expires_at is not None:
            exp = self.subscription_expires_at
            if exp.tzinfo is None:
                exp = exp.replace(tzinfo=timezone.utc)
            return exp < datetime.now(timezone.utc)
        return False

    @property
    def subscription_days_left(self):
        if self.subscription_expires_at is None:
            return None
        exp = self.subscription_expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=timezone.utc)
        delta_secs = (exp - datetime.now(timezone.utc)).total_seconds()
        if delta_secs <= 0:
            return 0
        return max(1, math.ceil(delta_secs / 86400))

class Service(Base):
    __tablename__ = "services"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id"), nullable=False)

    title = Column(String(100), nullable=False)
    category = Column(String(50), default="")
    description = Column(Text, default="")
    price = Column(String(40), default="")
    options_json = Column(Text, default="[]")
    image_url = Column(String(300), default="")
    is_available = Column(Boolean, default=True)

    company = relationship("Company", back_populates="services")

    @property
    def options(self):
        if not self.options_json:
            return []
        try:
            data = json.loads(self.options_json)
            return data if isinstance(data, list) else []
        except (TypeError, ValueError):
            return []

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(100), unique=True, index=True, nullable=False)
    hashed_password = Column(String(200), nullable=False)
    role = Column(String(20), default="owner")
    company_id = Column(Integer, ForeignKey("companies.id"), nullable=True)
    is_active = Column(Boolean, default=True)

class Order(Base):
    __tablename__ = "orders"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id"), nullable=False)
    customer_name = Column(String(100), nullable=False)
    customer_phone = Column(String(50), default="")
    source = Column(String(20), default="web")  # web, whatsapp
    delivery_type = Column(String(30), default="Entrega")
    address = Column(String(250), default="")
    payment_method = Column(String(40), default="Pix")
    items_text = Column(Text, nullable=False)
    total_display = Column(String(40), default="")
    status = Column(String(30), default="novo")  # novo, em_preparo, concluido, cancelado
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class WhatsAppConversation(Base):
    __tablename__ = "whatsapp_conversations"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id"), index=True, nullable=False)
    customer_phone = Column(String(50), index=True, nullable=False)
    customer_name = Column(String(100), default="")
    ai_paused_until = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
    updated_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    messages = relationship(
        "WhatsAppMessage",
        back_populates="conversation",
        cascade="all, delete-orphan",
        order_by="WhatsAppMessage.id",
        lazy="selectin"
    )


class WhatsAppMessage(Base):
    __tablename__ = "whatsapp_messages"

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(Integer, ForeignKey("whatsapp_conversations.id"), index=True, nullable=False)
    sender = Column(String(20), nullable=False)  # user, assistant, human_agent, system
    message_type = Column(String(20), default="text")  # text, audio, call
    text = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    conversation = relationship("WhatsAppConversation", back_populates="messages")


class Lead(Base):
    __tablename__ = "leads"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    business_name = Column(String(120), nullable=False)
    whatsapp = Column(String(40), nullable=False)
    city = Column(String(100), default="")
    segment = Column(String(60), default="Delivery / Alimentação")
    notes = Column(Text, default="")
    status = Column(String(30), default="novo")  # novo, em_contato, cliente, descartado
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
