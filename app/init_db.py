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
            ("menu_note", "TEXT DEFAULT ''"),
            ("logo_url", "VARCHAR(300) DEFAULT ''"),
            ("banner_url", "VARCHAR(300) DEFAULT ''"),
            ("video_url", "VARCHAR(300) DEFAULT ''"),
            ("tv_ticker_text", "TEXT DEFAULT ''"),
            ("theme_mode", "VARCHAR(20) DEFAULT 'light'"),
            ("layout_style", "VARCHAR(30) DEFAULT 'classic'"),
            ("order_channel", "VARCHAR(20) DEFAULT 'both'"),
            ("pix_key", "VARCHAR(150) DEFAULT ''"),
            ("require_prepaid_pix_web", "BOOLEAN DEFAULT FALSE"),
            ("web_order_security_mode", "VARCHAR(30) DEFAULT 'none'"),
            ("is_open", "BOOLEAN DEFAULT TRUE"),
            ("closed_message", "VARCHAR(250) DEFAULT ''"),
            ("auto_hours_enabled", "BOOLEAN DEFAULT FALSE"),
            ("auto_hours_timezone", "VARCHAR(50) DEFAULT 'America/Cuiaba'"),
            ("auto_hours_schedule_json", "TEXT DEFAULT '{}'"),
            ("delivery_fee_mode", "VARCHAR(20) DEFAULT 'none'"),
            ("delivery_fee_fixed", "VARCHAR(40) DEFAULT ''"),
            ("delivery_zones_json", "TEXT DEFAULT '[]'"),
            ("delivery_time_estimate", "VARCHAR(40) DEFAULT ''"),
            ("delivery_time_default", "VARCHAR(60) DEFAULT ''"),
            ("subscription_status", "VARCHAR(20) DEFAULT 'active'"),
            ("subscription_expires_at", "TIMESTAMP NULL"),
            ("coupons_json", "TEXT DEFAULT '[]'"),
            ("promotions_json", "TEXT DEFAULT '[]'"),
            ("business_type", "VARCHAR(20) DEFAULT 'delivery'"),
            ("booking_slot_minutes", "INTEGER DEFAULT 30"),
            ("insurance_plans", "TEXT DEFAULT ''"),
            ("team_members_json", "TEXT DEFAULT '[]'"),
            ("ai_avatar_name", "VARCHAR(60) DEFAULT ''"),
            ("ai_avatar_url", "VARCHAR(300) DEFAULT ''"),
            ("ai_avatar_video_url", "VARCHAR(300) DEFAULT ''"),
            ("instagram_url", "VARCHAR(300) DEFAULT ''"),
            ("maps_url", "VARCHAR(300) DEFAULT ''"),
            ("whatsapp_enabled", "BOOLEAN DEFAULT FALSE"),
            ("whatsapp_provider", "VARCHAR(20) DEFAULT 'simulator'"),
            ("whatsapp_instance", "VARCHAR(100) DEFAULT ''"),
            ("whatsapp_instance_2", "VARCHAR(100) DEFAULT ''"),
            ("whatsapp_evolution_url", "VARCHAR(300) DEFAULT ''"),
            ("whatsapp_evolution_key", "VARCHAR(200) DEFAULT ''"),
            ("whatsapp_phone_number_id", "VARCHAR(100) DEFAULT ''"),
            ("whatsapp_access_token", "TEXT DEFAULT ''"),
            ("whatsapp_verify_token", "VARCHAR(100) DEFAULT ''"),
            ("whatsapp_pause_minutes", "INTEGER DEFAULT 30"),
            ("whatsapp_audio_reply_mode", "VARCHAR(20) DEFAULT 'never'"),
            ("whatsapp_call_auto_reply", "VARCHAR(300) DEFAULT 'Olá! Não atendemos ligações por aqui, mas pode mandar um áudio ou texto que eu anoto seu pedido em segundos!'"),
        ],
        "services": [
            ("price", "VARCHAR(40) DEFAULT ''"),
            ("options_json", "TEXT DEFAULT '[]'"),
            ("image_url", "VARCHAR(300) DEFAULT ''"),
            ("is_available", "BOOLEAN DEFAULT TRUE"),
            ("category", "VARCHAR(50) DEFAULT ''"),
        ],
        "orders": [
            ("customer_phone", "VARCHAR(50) DEFAULT ''"),
            ("source", "VARCHAR(20) DEFAULT 'web'"),
            ("security_note", "VARCHAR(250) DEFAULT ''"),
        ],
        "appointments": [
            ("attachment_url", "VARCHAR(400) DEFAULT ''"),
        ],
        "whatsapp_conversations": [
            ("whatsapp_instance", "VARCHAR(100) DEFAULT ''"),
        ],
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
