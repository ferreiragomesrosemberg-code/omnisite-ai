import os
from dotenv import load_dotenv
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import declarative_base

load_dotenv()

# Em desenvolvimento usa SQLite; em produção basta definir DATABASE_URL no .env (ex: postgresql+asyncpg://...)
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite+aiosqlite:///./omnisite.db")

engine_kwargs = {"echo": False}
if not DATABASE_URL.startswith("sqlite"):
    engine_kwargs["pool_pre_ping"] = True
    engine_kwargs["pool_recycle"] = 300

engine = create_async_engine(DATABASE_URL, **engine_kwargs)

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
