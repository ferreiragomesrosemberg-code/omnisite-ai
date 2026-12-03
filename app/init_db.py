import asyncio
from sqlalchemy import select, text
from app.database import engine, Base, AsyncSessionLocal
from app.models import Company, Service, User
from app.security import get_password_hash

async def migrate_columns(conn):
    """Adiciona colunas novas com segurança tanto no SQLite quanto no PostgreSQL."""
    migrations = {
        "companies": [
            ("font_family", "VARCHAR(30) DEFAULT 'sans'"),
            ("section_title", "VARCHAR(60) DEFAULT 'Nossos Produtos & Serviços'"),
            ("logo_url", "VARCHAR(300) DEFAULT ''"),
            ("banner_url", "VARCHAR(300) DEFAULT ''"),
            ("video_url", "VARCHAR(300) DEFAULT ''"),
            ("order_channel", "VARCHAR(20) DEFAULT 'both'"),
            ("instagram_url", "VARCHAR(300) DEFAULT ''"),
            ("maps_url", "VARCHAR(300) DEFAULT ''"),
        ],
        "services": [
            ("price", "VARCHAR(40) DEFAULT ''"),
            ("image_url", "VARCHAR(300) DEFAULT ''"),
            ("is_available", "BOOLEAN DEFAULT TRUE"),
            ("category", "VARCHAR(50) DEFAULT ''"),
        ]
    }

    if conn.dialect.name == "sqlite":
        for table, cols in migrations.items():
            res = await conn.execute(text(f"PRAGMA table_info({table})"))
            existing = {row[1] for row in res.fetchall()}
            for col_name, col_def in cols:
                if col_name not in existing:
                    await conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_def}"))
    else:
        for table, cols in migrations.items():
            for col_name, col_def in cols:
                await conn.execute(text(f"ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {col_name} {col_def}"))

async def init_db():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await migrate_columns(conn)

    async with AsyncSessionLocal() as session:
        user_res = await session.execute(select(User))
        existing_users = user_res.scalars().all()

        if not existing_users:
            super_admin = User(
                email="admin@omnisite.com",
                hashed_password=get_password_hash("admin123"),
                role="admin",
                company_id=None
            )
            session.add(super_admin)
            await session.commit()

if __name__ == "__main__":
    asyncio.run(init_db())
