import asyncio
from sqlalchemy import select
from app.database import engine, Base, AsyncSessionLocal
from app.models import Company, Service, User
from app.security import get_password_hash

async def init_db():
    # Cria as tabelas se não existirem (incluindo a nova tabela users)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    async with AsyncSessionLocal() as session:
        # 1. Verifica se já existem usuários cadastrados
        user_res = await session.execute(select(User))
        existing_users = user_res.scalars().all()

        if not existing_users:
            print("Criando usuários de demonstração e o Super Admin...")

            # 👑 1. VOCÊ: O Super Administrador com acesso total à plataforma
            super_admin = User(
                email="admin@omnisite.com",
                hashed_password=get_password_hash("admin123"), # Senha criptografada
                role="admin",
                company_id=None
            )
            session.add(super_admin)

            # 2. Busca a empresa Espetaria se existir para criar o login do dono dela
            comp_res = await session.execute(select(Company).where(Company.slug == "espetaria"))
            espetaria = comp_res.scalar_one_or_none()

            if espetaria:
                # 🍢 2. O DONO DO CLIENTE: Acesso restrito apenas à Espetos&CIA
                owner_espetos = User(
                    email="dono@espetoscia.com",
                    hashed_password=get_password_hash("espeto123"),
                    role="owner",
                    company_id=espetaria.id
                )
                session.add(owner_espetos)

            await session.commit()
            print("✅ Usuários criados com sucesso: admin@omnisite.com e dono@espetoscia.com!")

if __name__ == "__main__":
    asyncio.run(init_db())