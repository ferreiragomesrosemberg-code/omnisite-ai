from sqlalchemy import Column, Integer, String, Text, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy import Boolean
from app.database import Base

class Company(Base):
    __tablename__ = "companies"

    id = Column(Integer, primary_key=True, index=True)
    
    # O slug é o identificador na URL (ex: 'barbearia-vip', 'clinica-sorriso')
    slug = Column(String(50), unique=True, index=True, nullable=False)
    
    # Dados visuais e cadastrais
    name = Column(String(100), nullable=False)
    tagline = Column(String(200), default="")
    primary_color = Column(String(20), default="blue") # Tema visual (blue, emerald, amber, etc.)
    
    # Dados de contato
    email = Column(String(100), default="")
    phone = Column(String(50), default="")
    address = Column(String(200), default="")
    hours = Column(String(100), default="")
    
    # 🧠 O Cérebro da IA para esta empresa!
    # Aqui o dono da empresa escreve regras, preços aproximados, políticas de atendimento.
    ai_prompt_context = Column(Text, default="")

    # Relacionamento 1 para N: Uma empresa pode ter múltiplos serviços
    # lazy="selectin" é a melhor prática para carregar relacionamentos no modo ASSÍNCRONO!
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
    description = Column(Text, default="")

    # Vincula o serviço de volta à sua empresa
    company = relationship("Company", back_populates="services")

class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(100), unique=True, index=True, nullable=False)
    hashed_password = Column(String(200), nullable=False)
    
    # "admin" (Você: acesso total) ou "owner" (Cliente: só a empresa dele)
    role = Column(String(20), default="owner")
    
    # Vinculado à empresa do cliente (para o Super Admin, esse campo fica None/vazio)
    company_id = Column(Integer, ForeignKey("companies.id"), nullable=True)
    
    is_active = Column(Boolean, default=True)