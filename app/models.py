from datetime import datetime, timedelta, timezone
import json
import math
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from sqlalchemy import Column, Integer, String, Text, ForeignKey, Boolean, DateTime
from sqlalchemy.orm import relationship
from app.database import Base

WEEKDAY_KEYS = ("mon", "tue", "wed", "thu", "fri", "sat", "sun")
WEEKDAY_LABELS_PT = {
    "mon": "Seg",
    "tue": "Ter",
    "wed": "Qua",
    "thu": "Qui",
    "fri": "Sex",
    "sat": "Sáb",
    "sun": "Dom",
}
BR_TZ_OFFSETS = {
    "America/Noronha": -2,
    "America/Sao_Paulo": -3,
    "America/Fortaleza": -3,
    "America/Bahia": -3,
    "America/Belem": -3,
    "America/Cuiaba": -4,
    "America/Manaus": -4,
    "America/Campo_Grande": -4,
    "America/Porto_Velho": -4,
    "America/Rio_Branco": -5,
}


def _get_brazil_tz(tz_name: str):
    name = (tz_name or "America/Cuiaba").strip()
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, KeyError, ValueError):
        offset_hours = BR_TZ_OFFSETS.get(name, -4)
        return timezone(timedelta(hours=offset_hours))


def _parse_hhmm(value: str):
    raw = str(value or "").strip()
    if ":" not in raw:
        return None
    parts = raw.split(":", 1)
    try:
        h = int(parts[0])
        m = int(parts[1])
        if 0 <= h <= 23 and 0 <= m <= 59:
            return h * 60 + m
    except ValueError:
        return None
    return None


def evaluate_company_open_state(company, now_utc: datetime | None = None) -> tuple[bool, str]:
    """
    Calcula se a loja está efetivamente aberta agora:
    - Se is_open == False (fechamento manual de emergência), sempre fica fechada.
    - Se auto_hours_enabled == False, fica aberta (modo manual normal).
    - Se auto_hours_enabled == True, avalia a grade semanal no fuso da empresa (suporta virada de meia-noite).
    """
    if company.is_open is False:
        return False, "Fechada manualmente"

    if not getattr(company, "auto_hours_enabled", False):
        return True, ""

    schedule = getattr(company, "auto_hours_schedule", None) or {}
    if not isinstance(schedule, dict) or not any(k in schedule for k in WEEKDAY_KEYS):
        return True, ""

    ref_utc = now_utc or datetime.now(timezone.utc)
    if ref_utc.tzinfo is None:
        ref_utc = ref_utc.replace(tzinfo=timezone.utc)
    local_now = ref_utc.astimezone(_get_brazil_tz(getattr(company, "auto_hours_timezone", "America/Cuiaba")))

    today_idx = local_now.weekday()
    today_key = WEEKDAY_KEYS[today_idx]
    prev_key = WEEKDAY_KEYS[(today_idx - 1) % 7]
    now_mins = local_now.hour * 60 + local_now.minute

    # 1. Verifica janela do dia anterior que vira a meia-noite (ex: 18:00 -> 01:00)
    prev_cfg = schedule.get(prev_key)
    if isinstance(prev_cfg, dict) and prev_cfg.get("enabled"):
        p_open = _parse_hhmm(prev_cfg.get("open"))
        p_close = _parse_hhmm(prev_cfg.get("close"))
        if p_open is not None and p_close is not None and p_open > p_close and now_mins < p_close:
            return True, f"Aberta pelo horário automático (até {prev_cfg.get('close')})"

    # 2. Verifica janela do dia atual
    today_cfg = schedule.get(today_key)
    if isinstance(today_cfg, dict) and today_cfg.get("enabled"):
        t_open = _parse_hhmm(today_cfg.get("open"))
        t_close = _parse_hhmm(today_cfg.get("close"))
        if t_open is not None and t_close is not None:
            if t_open < t_close and t_open <= now_mins < t_close:
                return True, f"Aberta pelo horário automático (até {today_cfg.get('close')})"
            if t_open > t_close and now_mins >= t_open:
                return True, f"Aberta pelo horário automático (até {today_cfg.get('close')})"
            if t_open == t_close:
                return True, "Aberta 24h pelo horário automático"

    # 3. Fechada pelo relógio — encontra o próximo horário de abertura
    if isinstance(today_cfg, dict) and today_cfg.get("enabled"):
        t_open = _parse_hhmm(today_cfg.get("open"))
        if t_open is not None and now_mins < t_open:
            return False, f"Fechada pelo horário automático (abre hoje às {today_cfg.get('open')})"

    for offset in range(1, 8):
        next_key = WEEKDAY_KEYS[(today_idx + offset) % 7]
        cfg = schedule.get(next_key)
        if isinstance(cfg, dict) and cfg.get("enabled") and _parse_hhmm(cfg.get("open")) is not None:
            day_label = "amanhã" if offset == 1 else WEEKDAY_LABELS_PT[next_key]
            return False, f"Fechada pelo horário automático (abre {day_label} às {cfg.get('open')})"

    return False, "Fechada pelo horário automático"

class Company(Base):
    __tablename__ = "companies"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(50), unique=True, index=True, nullable=False)
    name = Column(String(100), nullable=False)
    tagline = Column(String(200), default="")
    business_type = Column(String(20), default="delivery")  # delivery, retail, clinic

    # Personalização Visual
    primary_color = Column(String(20), default="blue")
    font_family = Column(String(30), default="sans")
    theme_mode = Column(String(20), default="light")  # light, dark
    layout_style = Column(String(30), default="classic")  # classic, hero_cover, editorial, compact_menu
    section_title = Column(String(60), default="Nossos Produtos & Serviços")
    menu_note = Column(Text, default="")
    logo_url = Column(String(300), default="")
    banner_url = Column(String(300), default="")
    video_url = Column(String(300), default="")
    tv_ticker_text = Column(Text, default="")
    ai_avatar_name = Column(String(60), default="")
    ai_avatar_url = Column(String(300), default="")
    ai_avatar_video_url = Column(String(300), default="")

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
    web_order_security_mode = Column(String(30), default="none")  # none, prepaid_pix, confirm_all_whatsapp, smart_shield
    is_open = Column(Boolean, default=True)
    closed_message = Column(String(250), default="")
    auto_hours_enabled = Column(Boolean, default=False)
    auto_hours_timezone = Column(String(50), default="America/Cuiaba")
    auto_hours_schedule_json = Column(Text, default="{}")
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
    booking_slot_minutes = Column(Integer, default=30)
    insurance_plans = Column(Text, default="")
    team_members_json = Column(Text, default="[]")
    ai_prompt_context = Column(Text, default="")

    # Integração WhatsApp Multi-tenant (por empresa)
    whatsapp_enabled = Column(Boolean, default=False)
    whatsapp_provider = Column(String(20), default="simulator")  # simulator, evolution, cloud_api
    whatsapp_instance = Column(String(100), default="")
    whatsapp_instance_2 = Column(String(100), default="")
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
    def team_members(self):
        if not self.team_members_json:
            return []
        try:
            data = json.loads(self.team_members_json)
            return data if isinstance(data, list) else []
        except (TypeError, ValueError):
            return []

    @property
    def auto_hours_schedule(self):
        if not self.auto_hours_schedule_json:
            return {}
        try:
            data = json.loads(self.auto_hours_schedule_json)
            return data if isinstance(data, dict) else {}
        except (TypeError, ValueError):
            return {}

    @property
    def effective_is_open(self) -> bool:
        is_open_now, _ = evaluate_company_open_state(self)
        return is_open_now

    @property
    def auto_hours_status_note(self) -> str:
        _, note = evaluate_company_open_state(self)
        return note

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
    status = Column(String(30), default="novo")  # novo, aguardando_pix, aguardando_confirmacao, em_preparo, concluido, cancelado, descartado_seguranca
    security_note = Column(String(250), default="")
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class WhatsAppConversation(Base):
    __tablename__ = "whatsapp_conversations"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id"), index=True, nullable=False)
    customer_phone = Column(String(50), index=True, nullable=False)
    customer_name = Column(String(100), default="")
    whatsapp_instance = Column(String(100), default="")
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


class Appointment(Base):
    __tablename__ = "appointments"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id"), index=True, nullable=False)
    patient_name = Column(String(120), nullable=False)
    patient_phone = Column(String(50), default="")
    service_title = Column(String(150), nullable=False)
    professional_name = Column(String(120), default="")
    appointment_date = Column(String(10), index=True, nullable=False)  # YYYY-MM-DD
    appointment_time = Column(String(5), nullable=False)  # HH:MM
    insurance_plan = Column(String(80), default="Particular")
    notes = Column(Text, default="")
    attachment_url = Column(String(400), default="")
    source = Column(String(20), default="web")  # web, whatsapp, manual
    status = Column(String(30), default="agendado")  # agendado, confirmado, em_atendimento, concluido, cancelado
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
