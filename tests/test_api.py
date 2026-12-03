import os
import pytest
import pytest_asyncio
from httpx import AsyncClient, ASGITransport
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession

from app.main import app
from app.database import Base, get_db
from app.models import User, Company
from app.security import get_password_hash

TEST_DB_FILE = "./test_omnisite.db"
TEST_DATABASE_URL = f"sqlite+aiosqlite:///{TEST_DB_FILE}"

test_engine = create_async_engine(TEST_DATABASE_URL, echo=False)
TestSessionLocal = async_sessionmaker(
    bind=test_engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False,
)

async def override_get_db():
    async with TestSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()

app.dependency_overrides[get_db] = override_get_db

@pytest_asyncio.fixture(scope="module", autouse=True)
async def setup_test_db():
    """Cria um banco SQLite limpo só para os testes e remove no final."""
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        await conn.run_sync(Base.metadata.create_all)

    async with TestSessionLocal() as session:
        comp_a = Company(slug="loja-a", name="Loja A", phone="65999991111")
        comp_b = Company(slug="loja-b", name="Loja B", phone="65999992222")
        session.add_all([comp_a, comp_b])
        await session.flush()

        admin = User(
            email="admin@test.com",
            hashed_password=get_password_hash("admin123"),
            role="admin",
            company_id=None,
        )
        owner_a = User(
            email="donoa@test.com",
            hashed_password=get_password_hash("dono123"),
            role="owner",
            company_id=comp_a.id,
        )
        session.add_all([admin, owner_a])
        await session.commit()

    yield

    await test_engine.dispose()
    if os.path.exists(TEST_DB_FILE):
        os.remove(TEST_DB_FILE)

@pytest.mark.asyncio
async def test_login_admin_and_invalid_password():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Senha errada -> 401
        bad_res = await client.post(
            "/api/auth/login",
            data={"username": "admin@test.com", "password": "wrong"},
        )
        assert bad_res.status_code == 401

        # Senha correta -> 200 com token JWT
        ok_res = await client.post(
            "/api/auth/login",
            data={"username": "admin@test.com", "password": "admin123"},
        )
        assert ok_res.status_code == 200
        body = ok_res.json()
        assert "access_token" in body
        assert body["role"] == "admin"

@pytest.mark.asyncio
async def test_create_company_requires_admin():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Sem token -> 401
        unauth = await client.post("/api/companies/", json={"slug": "loja-c", "name": "Loja C"})
        assert unauth.status_code == 401

        # Com token admin -> 201
        login = await client.post(
            "/api/auth/login",
            data={"username": "admin@test.com", "password": "admin123"},
        )
        token = login.json()["access_token"]

        created = await client.post(
            "/api/companies/",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "slug": "loja-c",
                "name": "Loja C",
                "services": [{"title": "Espeto Teste", "price": "R$ 25,00"}],
            },
        )
        assert created.status_code == 201
        assert created.json()["slug"] == "loja-c"

@pytest.mark.asyncio
async def test_owner_cannot_edit_other_company():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        token_a = login.json()["access_token"]

        # Dono A tentando editar Loja B -> 403 Forbidden
        forbidden = await client.put(
            "/api/companies/loja-b",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"name": "Loja B Hackeada"},
        )
        assert forbidden.status_code == 403

        # Dono A editando a própria Loja A -> 200 OK
        allowed = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"tagline": "Atualizada pelo dono!"},
        )
        assert allowed.status_code == 200
        assert allowed.json()["tagline"] == "Atualizada pelo dono!"

@pytest.mark.asyncio
async def test_create_and_list_orders():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # Visitante cria pedido na Loja A
        order_res = await client.post(
            "/api/companies/loja-a/orders",
            json={
                "customer_name": "Carlos",
                "delivery_type": "Entrega",
                "address": "Rua 1, Centro",
                "payment_method": "Pix",
                "items_text": "• 2x Espeto",
                "total_display": "R$ 50,00",
            },
        )
        assert order_res.status_code == 201
        assert order_res.json()["status"] == "novo"

        # Dono A lista os pedidos da Loja A
        login = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        token_a = login.json()["access_token"]
        list_res = await client.get(
            "/api/companies/loja-a/orders",
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert list_res.status_code == 200
        assert len(list_res.json()) == 1
        assert list_res.json()[0]["customer_name"] == "Carlos"

@pytest.mark.asyncio
async def test_chat_rate_limit():
    from app.routers.chat import _chat_requests_by_ip, RATE_LIMIT_MAX
    from app.services.ai_service import ai_service

    _chat_requests_by_ip.clear()
    original_client = ai_service.client
    ai_service.client = None  # Usa modo demonstração para não gastar cota real nos testes

    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            for _ in range(RATE_LIMIT_MAX):
                res = await client.post("/api/companies/loja-a/chat", json={"message": "Oi"})
                assert res.status_code == 200

            blocked = await client.post("/api/companies/loja-a/chat", json={"message": "Spam"})
            assert blocked.status_code == 429
    finally:
        ai_service.client = original_client
        _chat_requests_by_ip.clear()
