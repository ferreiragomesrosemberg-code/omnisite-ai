from datetime import datetime, timezone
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
    section_title = Column(String(60), default="Nossos Produtos & Serviços")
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
    ai_prompt_context = Column(Text, default="")

    services = relationship(
        "Service",
        back_populates="company",
        cascade="all, delete-orphan",
        lazy="selectin"
    )

class Service(Base):
    __tablename__ = "services"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id"), nullable=False)

    title = Column(String(100), nullable=False)
    category = Column(String(50), default="")
    description = Column(Text, default="")
    price = Column(String(40), default="")
    image_url = Column(String(300), default="")
    is_available = Column(Boolean, default=True)

    company = relationship("Company", back_populates="services")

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
    delivery_type = Column(String(30), default="Entrega")
    address = Column(String(250), default="")
    payment_method = Column(String(40), default="Pix")
    items_text = Column(Text, nullable=False)
    total_display = Column(String(40), default="")
    status = Column(String(30), default="novo")  # novo, em_preparo, concluido, cancelado
    created_at = Column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))
