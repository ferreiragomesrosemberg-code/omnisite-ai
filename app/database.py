from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import declarative_base

# Driver assíncrono para SQLite
DATABASE_URL = "sqlite+aiosqlite:///./omnisite.db"

# Engine assíncrono
engine = create_async_engine(DATABASE_URL, echo=False)

# Fábrica de sessões assíncronas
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