import os
from dotenv import load_dotenv
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import declarative_base

load_dotenv()

# Em desenvolvimento usa SQLite; em produção basta definir DATABASE_URL no .env (ex: postgresql+asyncpg://...)
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite+aiosqlite:///./omnisite.db")

engine = create_async_engine(DATABASE_URL, echo=False)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False
)

Base = declarative_base()

async def get_db():
    """Gera uma sessão assíncrona do banco para cada requisição com fechamento automático."""
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
