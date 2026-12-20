import os
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from dotenv import load_dotenv
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import declarative_base

load_dotenv()


def _normalize_database_url(raw_url: str) -> tuple[str, dict]:
    """Normaliza URLs Postgres (Neon, Supabase, Render) para asyncpg + SSL automaticamente."""
    url = (raw_url or "sqlite+aiosqlite:///./omnisite.db").strip()
    if url.startswith("postgres://"):
        url = "postgresql+asyncpg://" + url[len("postgres://"):]
    elif url.startswith("postgresql://"):
        url = "postgresql+asyncpg://" + url[len("postgresql://"):]

    connect_args: dict = {}
    if url.startswith("postgresql+asyncpg://"):
        parts = urlsplit(url)
        query_items = parse_qsl(parts.query, keep_blank_values=True)
        filtered_query = []
        needs_ssl = False
        for k, v in query_items:
            kl = k.lower()
            if kl == "sslmode":
                if v.lower() not in ("disable", "allow"):
                    needs_ssl = True
            elif kl == "channel_binding":
                # asyncpg não aceita o parâmetro channel_binding na query string
                continue
            else:
                filtered_query.append((k, v))
        if needs_ssl or ".neon.tech" in (parts.hostname or "").lower():
            connect_args["ssl"] = "require"
        url = urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(filtered_query), parts.fragment))
    return url, connect_args


# Em desenvolvimento usa SQLite; em produção basta definir DATABASE_URL no .env (ex: postgresql+asyncpg://...)
DATABASE_URL, _connect_args = _normalize_database_url(
    os.getenv("DATABASE_URL", "sqlite+aiosqlite:///./omnisite.db")
)

engine_kwargs: dict = {"echo": False}
if not DATABASE_URL.startswith("sqlite"):
    engine_kwargs["pool_pre_ping"] = True
    engine_kwargs["pool_recycle"] = 240
    if _connect_args:
        engine_kwargs["connect_args"] = _connect_args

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
