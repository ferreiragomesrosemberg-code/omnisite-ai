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


@pytest.mark.asyncio
async def test_whatsapp_multitenant_config_and_full_order_flow():
    from app.services.ai_service import ai_service

    original_client = ai_service.client
    ai_service.client = None  # Modo demonstração determinístico nos testes

    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # Login Dono A e Admin
            login_a = await client.post(
                "/api/auth/login",
                data={"username": "donoa@test.com", "password": "dono123"},
            )
            token_a = login_a.json()["access_token"]

            login_admin = await client.post(
                "/api/auth/login",
                data={"username": "admin@test.com", "password": "admin123"},
            )
            token_admin = login_admin.json()["access_token"]

            # Dono A não pode alterar WhatsApp da Loja B -> 403
            forbidden = await client.put(
                "/api/companies/loja-b/whatsapp/config",
                headers={"Authorization": f"Bearer {token_a}"},
                json={"whatsapp_provider": "evolution"},
            )
            assert forbidden.status_code == 403

            # Loja A escolhe Simulador ativo; Loja B escolhe Meta Cloud API (multi-tenant independente!)
            cfg_a = await client.put(
                "/api/companies/loja-a/whatsapp/config",
                headers={"Authorization": f"Bearer {token_a}"},
                json={
                    "whatsapp_enabled": True,
                    "whatsapp_provider": "simulator",
                    "whatsapp_pause_minutes": 15,
                },
            )
            assert cfg_a.status_code == 200
            assert cfg_a.json()["whatsapp_provider"] == "simulator"

            cfg_b = await client.put(
                "/api/companies/loja-b/whatsapp/config",
                headers={"Authorization": f"Bearer {token_admin}"},
                json={
                    "whatsapp_enabled": True,
                    "whatsapp_provider": "cloud_api",
                    "whatsapp_verify_token": "segredo-loja-b",
                },
            )
            assert cfg_b.status_code == 200
            assert cfg_b.json()["whatsapp_provider"] == "cloud_api"

            # Verificação oficial de webhook da Meta Cloud API para Loja B
            verify_ok = await client.get(
                "/api/whatsapp/webhook/cloud/loja-b",
                params={
                    "hub.mode": "subscribe",
                    "hub.verify_token": "segredo-loja-b",
                    "hub.challenge": "123456",
                },
            )
            assert verify_ok.status_code == 200
            assert verify_ok.text == "123456"

            verify_bad = await client.get(
                "/api/whatsapp/webhook/cloud/loja-b",
                params={
                    "hub.mode": "subscribe",
                    "hub.verify_token": "errado",
                    "hub.challenge": "123456",
                },
            )
            assert verify_bad.status_code == 403

            # 1. Simular pedido via WhatsApp -> cria pedido automático com source='whatsapp'
            sim_order = await client.post(
                "/api/companies/loja-a/whatsapp/simulate",
                headers={"Authorization": f"Bearer {token_a}"},
                json={
                    "customer_phone": "5565999998888",
                    "customer_name": "Maria",
                    "message": "Quero pedir 2 X-Bacon na Rua das Flores, pago no Pix",
                },
            )
            assert sim_order.status_code == 200
            body = sim_order.json()
            assert body["created_order"] is not None
            assert body["created_order"]["source"] == "whatsapp"
            assert body["created_order"]["customer_phone"] == "5565999998888"
            order_id = body["created_order"]["id"]
            conv_id = body["conversation_id"]

            # 2. Mudar status do pedido -> envia notificação automática no histórico do WhatsApp!
            upd_status = await client.put(
                f"/api/orders/{order_id}/status",
                headers={"Authorization": f"Bearer {token_a}"},
                json={"status": "em_preparo"},
            )
            assert upd_status.status_code == 200

            msgs_res = await client.get(
                f"/api/companies/loja-a/whatsapp/conversations/{conv_id}/messages",
                headers={"Authorization": f"Bearer {token_a}"},
            )
            assert msgs_res.status_code == 200
            assert any(m["sender"] == "system" and "em preparo" in m["text"] for m in msgs_res.json())

            # 3. Simular ligação -> responde com auto-resposta
            sim_call = await client.post(
                "/api/companies/loja-a/whatsapp/simulate",
                headers={"Authorization": f"Bearer {token_a}"},
                json={
                    "customer_phone": "5565999998888",
                    "customer_name": "Maria",
                    "event_type": "call",
                },
            )
            assert sim_call.status_code == 200
            assert "ligações" in sim_call.json()["reply"].lower() or "áudio" in sim_call.json()["reply"].lower()

            # 4. Simular áudio -> processa bytes do áudio
            sim_audio = await client.post(
                "/api/companies/loja-a/whatsapp/simulate-audio",
                headers={"Authorization": f"Bearer {token_a}"},
                data={"customer_phone": "5565999998888", "customer_name": "Maria"},
                files={"file": ("nota.ogg", b"OggS-fake-audio-bytes", "audio/ogg")},
            )
            assert sim_audio.status_code == 200
            assert sim_audio.json()["handled"] is True

            # 5. Cliente pede atendente humano -> IA pausa automaticamente e fica muda na próxima msg
            handoff = await client.post(
                "/api/companies/loja-a/whatsapp/simulate",
                headers={"Authorization": f"Bearer {token_a}"},
                json={
                    "customer_phone": "5565999998888",
                    "customer_name": "Maria",
                    "message": "Quero falar com um atendente humano",
                },
            )
            assert handoff.status_code == 200
            assert handoff.json()["handoff_to_human"] is True
            assert handoff.json()["ai_paused"] is True

            silenced = await client.post(
                "/api/companies/loja-a/whatsapp/simulate",
                headers={"Authorization": f"Bearer {token_a}"},
                json={
                    "customer_phone": "5565999998888",
                    "customer_name": "Maria",
                    "message": "Tem alguém aí?",
                },
            )
            assert silenced.status_code == 200
            assert silenced.json()["ai_paused"] is True
            assert silenced.json()["reply"] == ""

            # 6. Webhook Evolution ignora grupos e detecta fromMe (pausa humana pelo celular do dono)
            group_evt = await client.post(
                "/api/whatsapp/webhook/evolution/loja-a",
                json={
                    "event": "messages.upsert",
                    "data": {
                        "key": {"remoteJid": "120363000000@g.us", "fromMe": False},
                        "message": {"conversation": "Mensagem de grupo"},
                    },
                },
            )
            assert group_evt.status_code == 200
            assert group_evt.json()["ignored"] is True

            from_me_evt = await client.post(
                "/api/whatsapp/webhook/evolution/loja-a",
                json={
                    "event": "messages.upsert",
                    "data": {
                        "key": {"remoteJid": "5565999997777@s.whatsapp.net", "fromMe": True},
                        "message": {"conversation": "Oi, aqui é o dono falando!"},
                    },
                },
            )
            assert from_me_evt.status_code == 200
            assert from_me_evt.json()["human_takeover"] is True
    finally:
        ai_service.client = original_client


@pytest.mark.asyncio
async def test_service_options_and_menu_note():
    from app.services.ai_service import build_company_context
    from types import SimpleNamespace

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        token = login.json()["access_token"]

        note = "Simples: acompanha mandioca e farofa • Completo: arroz, farofa, vinagrete e mandioca"
        upd = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "menu_note": note,
                "services": [
                    {
                        "title": "Espeto de Carne",
                        "category": "Espetos",
                        "description": "Assado na brasa",
                        "price": "",
                        "options": [
                            {"name": "Simples", "price": "R$ 15,00", "description": "Mandioca e farofa"},
                            {"name": "Completo", "price": "R$ 26,00", "description": "Arroz, farofa, vinagrete e mandioca"},
                        ],
                    },
                    {
                        "title": "Coca-Cola Lata",
                        "category": "Bebidas",
                        "description": "350ml gelada",
                        "price": "R$ 6,00",
                        "options": [],
                    },
                ],
            },
        )
        assert upd.status_code == 200
        body = upd.json()
        assert body["menu_note"] == note
        assert len(body["services"]) == 2
        assert len(body["services"][0]["options"]) == 2
        assert body["services"][0]["options"][0]["name"] == "Simples"
        assert body["services"][0]["options"][1]["price"] == "R$ 26,00"
        assert body["services"][1]["options"] == []

        # Valida também o contexto gerado para a IA (Site e WhatsApp)
        fake_company = SimpleNamespace(
            name=body["name"],
            tagline="",
            hours="",
            phone="",
            address="",
            section_title="Cardápio",
            menu_note=body["menu_note"],
            ai_prompt_context="",
            services=[SimpleNamespace(**s) for s in body["services"]],
        )
        ctx = build_company_context(fake_company)
        assert "OBSERVAÇÕES / LEGENDA DO CARDÁPIO:" in ctx
        assert "Simples (R$ 15,00) - Mandioca e farofa" in ctx
        assert "Completo (R$ 26,00) - Arroz, farofa, vinagrete e mandioca" in ctx
        assert "Coca-Cola Lata (Preço: R$ 6,00)" in ctx


@pytest.mark.asyncio
async def test_store_open_closed_and_delivery_zones():
    from app.services.ai_service import ai_service, build_company_context
    from types import SimpleNamespace

    original_client = ai_service.client
    ai_service.client = None
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            login = await client.post(
                "/api/auth/login",
                data={"username": "donoa@test.com", "password": "dono123"},
            )
            token = login.json()["access_token"]

            # 1. Fecha a loja e configura taxa de entrega por bairro
            upd = await client.put(
                "/api/companies/loja-a",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "is_open": False,
                    "closed_message": "Abrimos hoje às 18h!",
                    "delivery_fee_mode": "neighborhood",
                    "delivery_zones": [
                        {"name": "Centro", "fee": "R$ 5,00"},
                        {"name": "CPA", "fee": "R$ 8,00"},
                    ],
                },
            )
            assert upd.status_code == 200
            body = upd.json()
            assert body["is_open"] is False
            assert body["closed_message"] == "Abrimos hoje às 18h!"
            assert body["delivery_fee_mode"] == "neighborhood"
            assert len(body["delivery_zones"]) == 2

            # 2. Pedido no site deve ser bloqueado enquanto fechada
            blocked_web = await client.post(
                "/api/companies/loja-a/orders",
                json={
                    "customer_name": "Carlos",
                    "delivery_type": "Entrega",
                    "address": "Rua 1",
                    "payment_method": "Pix",
                    "items_text": "• 1x Espeto",
                    "total_display": "R$ 20,00",
                },
            )
            assert blocked_web.status_code == 400
            assert "18h" in blocked_web.json()["detail"]

            # 3. Pedido no WhatsApp IA também NÃO deve ser criado enquanto fechada
            blocked_wa = await client.post(
                "/api/companies/loja-a/whatsapp/simulate",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "customer_phone": "5565988881111",
                    "customer_name": "Carlos",
                    "message": "Quero pedir 2 espetos agora!",
                },
            )
            assert blocked_wa.status_code == 200
            assert blocked_wa.json()["created_order"] is None
            assert "fechada" in blocked_wa.json()["reply"].lower()

            # 4. Contexto da IA deve conter status fechado e tabela de bairros
            fake_company = SimpleNamespace(
                name=body["name"],
                tagline="",
                hours="18h às 23h",
                phone="",
                address="",
                section_title="Cardápio",
                menu_note="",
                is_open=body["is_open"],
                closed_message=body["closed_message"],
                delivery_fee_mode=body["delivery_fee_mode"],
                delivery_fee_fixed="",
                delivery_zones=body["delivery_zones"],
                ai_prompt_context="",
                services=[],
            )
            ctx = build_company_context(fake_company)
            assert "FECHADA NO MOMENTO" in ctx
            assert "Centro: R$ 5,00" in ctx
            assert "CPA: R$ 8,00" in ctx

            # 5. Reabre a loja e pedido volta a funcionar
            reopen = await client.put(
                "/api/companies/loja-a",
                headers={"Authorization": f"Bearer {token}"},
                json={"is_open": True},
            )
            assert reopen.status_code == 200
            assert reopen.json()["is_open"] is True
    finally:
        ai_service.client = original_client


@pytest.mark.asyncio
async def test_coupons_validation_and_sales_report():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login_a = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        token_a = login_a.json()["access_token"]

        # 1. Cadastra cupom ZAP10 (10% OFF, mínimo R$ 30)
        upd = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {token_a}"},
            json={
                "is_open": True,
                "coupons": [
                    {
                        "code": "zap10",
                        "discount_type": "percent",
                        "value": 10,
                        "min_order": 30,
                        "is_active": True,
                    }
                ],
            },
        )
        assert upd.status_code == 200
        assert upd.json()["has_active_coupons"] is True
        assert "coupons" not in upd.json()  # Não expõe códigos secretos na rota pública!

        # 2. Valida cupom abaixo do mínimo -> inválido
        low = await client.post(
            "/api/companies/loja-a/coupons/validate",
            json={"code": "ZAP10", "subtotal": 20.0},
        )
        assert low.status_code == 200
        assert low.json()["valid"] is False

        # 3. Valida cupom válido acima do mínimo -> R$ 5,00 OFF sobre R$ 50,00
        ok = await client.post(
            "/api/companies/loja-a/coupons/validate",
            json={"code": "zap10", "subtotal": 50.0},
        )
        assert ok.status_code == 200
        assert ok.json()["valid"] is True
        assert ok.json()["discount_amount"] == 5.0

        # 4. Cria pedidos para validar relatório + economia iFood
        o1 = await client.post(
            "/api/companies/loja-a/orders",
            json={
                "customer_name": "Ana",
                "delivery_type": "Entrega",
                "address": "Rua A, 10",
                "payment_method": "Pix",
                "items_text": "• 2x Espeto de Carne (Completo) (R$ 34,00)\n• Cupom ZAP10: -R$ 6,80",
                "total_display": "R$ 61,20",
            },
        )
        assert o1.status_code == 201

        # 5. Dono A não pode ver relatório da Loja B -> 403
        forb = await client.get(
            "/api/companies/loja-b/reports?days=30",
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert forb.status_code == 403

        # 5b. Super-Admin da plataforma também NÃO tem acesso ao relatório financeiro da loja -> 403
        login_admin = await client.post(
            "/api/auth/login",
            data={"username": "admin@test.com", "password": "admin123"},
        )
        token_admin = login_admin.json()["access_token"]
        admin_forb = await client.get(
            "/api/companies/loja-a/reports?days=30",
            headers={"Authorization": f"Bearer {token_admin}"},
        )
        assert admin_forb.status_code == 403

        # 6. Dono A consulta seu relatório de 30 dias
        rep = await client.get(
            "/api/companies/loja-a/reports?days=30",
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert rep.status_code == 200
        data = rep.json()
        assert data["total_orders"] >= 1
        assert data["total_revenue"] >= 61.20
        assert data["coupons_used"] >= 1
        assert data["ifood_savings_15"] == round(data["total_revenue"] * 0.15, 2)
        assert any("Espeto de Carne (Completo)" in it["name"] for it in data["top_items"])

        # 7. Exclusão de comanda: dono pode excluir pedido de teste e ele some da lista
        created_id = o1.json()["id"]
        del_res = await client.delete(
            f"/api/orders/{created_id}",
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert del_res.status_code == 200
        assert del_res.json()["deleted"] is True


@pytest.mark.asyncio
async def test_promotions_and_ai_recommendations_context():
    from app.services.ai_service import build_company_context
    from types import SimpleNamespace

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        token = login.json()["access_token"]

        upd = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "promotions": [
                    {
                        "badge": "Combo da Semana",
                        "title": "Combo 2 Espetos + 2 Refris",
                        "description": "Espetos completos + 2 latas",
                        "original_price": "R$ 80,00",
                        "price": "R$ 69,90",
                        "is_active": True,
                    },
                    {
                        "badge": "Antiga",
                        "title": "Promoção Pausada",
                        "price": "R$ 10,00",
                        "is_active": False,
                    },
                ]
            },
        )
        assert upd.status_code == 200
        body = upd.json()
        assert len(body["promotions"]) == 2
        assert body["promotions"][0]["badge"] == "Combo da Semana"

        fake_company = SimpleNamespace(
            name=body["name"],
            tagline="",
            hours="17h às 00h",
            phone="",
            address="",
            section_title="Cardápio",
            menu_note="",
            is_open=True,
            closed_message="",
            delivery_fee_mode="none",
            delivery_fee_fixed="",
            delivery_zones=[],
            coupons=[],
            promotions=body["promotions"],
            ai_prompt_context="",
            services=[],
        )
        ctx = build_company_context(
            fake_company,
            top_items=["Espeto de Carne (Completo)", "Picanha (Simples)"],
        )
        assert "PROMOÇÕES E COMBOS EM DESTAQUE ATIVOS" in ctx
        assert "[Combo da Semana] Combo 2 Espetos + 2 Refris (de R$ 80,00 por R$ 69,90)" in ctx
        assert "Promoção Pausada" not in ctx
        assert "ITENS MAIS VENDIDOS DA LOJA" in ctx
        assert "Espeto de Carne (Completo)" in ctx


@pytest.mark.asyncio
async def test_prepaid_pix_and_order_rate_limit():
    from app.routers.orders import _order_requests_by_ip, ORDER_RATE_LIMIT_MAX

    _order_requests_by_ip.clear()
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            login = await client.post(
                "/api/auth/login",
                data={"username": "donoa@test.com", "password": "dono123"},
            )
            token = login.json()["access_token"]

            # 1. Configura chave Pix e exige Pix antecipado em pedidos diretos pelo site
            upd = await client.put(
                "/api/companies/loja-a",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "is_open": True,
                    "pix_key": "espetosecia@pix.com.br",
                    "require_prepaid_pix_web": True,
                },
            )
            assert upd.status_code == 200
            assert upd.json()["pix_key"] == "espetosecia@pix.com.br"
            assert upd.json()["require_prepaid_pix_web"] is True

            # 2. Cria pedidos até o limite -> nascem como 'aguardando_pix' e salvam telefone
            for i in range(ORDER_RATE_LIMIT_MAX):
                res = await client.post(
                    "/api/companies/loja-a/orders",
                    json={
                        "customer_name": f"Cliente {i}",
                        "customer_phone": "65999990000",
                        "delivery_type": "Entrega",
                        "address": "Rua Pix, 10",
                        "payment_method": "Dinheiro",
                        "items_text": "• 1x Picanha",
                        "total_display": "R$ 55,00",
                    },
                )
                assert res.status_code == 201
                body = res.json()
                assert body["status"] == "aguardando_pix"
                assert body["payment_method"] == "Pix (Antecipado)"
                assert body["customer_phone"] == "65999990000"

            # 3. Próximo pedido seguido pelo mesmo IP -> bloqueado com 429 (anti-trote)
            blocked = await client.post(
                "/api/companies/loja-a/orders",
                json={
                    "customer_name": "Trote",
                    "customer_phone": "65900000000",
                    "delivery_type": "Entrega",
                    "address": "Rua Falsa",
                    "payment_method": "Pix",
                    "items_text": "• 50x Picanha",
                    "total_display": "R$ 2.750,00",
                },
            )
            assert blocked.status_code == 429
    finally:
        _order_requests_by_ip.clear()


@pytest.mark.asyncio
async def test_whatsapp_gps_location_and_reverse_geo(monkeypatch):
    from app.services.ai_service import ai_service
    import app.routers.whatsapp as wa_router
    import app.main as main_mod

    async def fake_reverse(lat: float, lng: float):
        return {
            "lat": lat,
            "lng": lng,
            "road": "Av. Marechal Rondon",
            "house_number": "",
            "neighborhood": "Jd. Bela Vista",
            "city": "Cuiabá",
            "formatted": "Av. Marechal Rondon - Jd. Bela Vista",
            "maps_url": f"https://www.google.com/maps?q={lat:.6f},{lng:.6f}",
        }

    monkeypatch.setattr(wa_router, "reverse_geocode", fake_reverse)
    monkeypatch.setattr(main_mod, "reverse_geocode", fake_reverse)

    original_client = ai_service.client
    ai_service.client = None
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Endpoint público /api/geo/reverse para o botão GPS do carrinho
            geo_res = await client.get("/api/geo/reverse", params={"lat": -15.6014, "lng": -56.0979})
            assert geo_res.status_code == 200
            geo_data = geo_res.json()
            assert geo_data["road"] == "Av. Marechal Rondon"
            assert geo_data["neighborhood"] == "Jd. Bela Vista"
            assert "google.com/maps?q=-15.601400,-56.097900" in geo_data["maps_url"]

            # 2. Webhook Evolution API recebendo pino de localização
            evo_loc = await client.post(
                "/api/whatsapp/webhook/evolution/loja-a",
                json={
                    "event": "messages.upsert",
                    "data": {
                        "key": {"remoteJid": "5565999112233@s.whatsapp.net", "fromMe": False},
                        "pushName": "Pedro",
                        "message": {
                            "locationMessage": {
                                "degreesLatitude": -15.6014,
                                "degreesLongitude": -56.0979,
                            }
                        },
                    },
                },
            )
            assert evo_loc.status_code == 200
            assert evo_loc.json()["handled"] is True
            assert "Av. Marechal Rondon" in evo_loc.json()["reply"] or evo_loc.json()["conversation_id"] > 0

            # 3. Simulador com event_type='location'
            login = await client.post(
                "/api/auth/login",
                data={"username": "donoa@test.com", "password": "dono123"},
            )
            token = login.json()["access_token"]
            sim_loc = await client.post(
                "/api/companies/loja-a/whatsapp/simulate",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "customer_phone": "5565999112233",
                    "customer_name": "Pedro",
                    "event_type": "location",
                    "latitude": -15.6014,
                    "longitude": -56.0979,
                },
            )
            assert sim_loc.status_code == 200
            assert sim_loc.json()["handled"] is True
    finally:
        ai_service.client = original_client


@pytest.mark.asyncio
async def test_import_menu_from_image_requires_auth_and_parses_items():
    from app.services.ai_service import ai_service

    original_client = ai_service.client
    ai_service.client = None
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Sem login -> 401
            unauth = await client.post(
                "/api/companies/import-menu-image",
                files={"file": ("cardapio.jpg", b"\xff\xd8\xfffakejpg", "image/jpeg")},
            )
            assert unauth.status_code == 401

            # 2. Com login -> retorna itens estruturados (incluindo variações!)
            login = await client.post(
                "/api/auth/login",
                data={"username": "donoa@test.com", "password": "dono123"},
            )
            token = login.json()["access_token"]

            ok = await client.post(
                "/api/companies/import-menu-image",
                headers={"Authorization": f"Bearer {token}"},
                data={"default_category": "Porções"},
                files={"file": ("cardapio.jpg", b"\xff\xd8\xfffakejpg", "image/jpeg")},
            )
            assert ok.status_code == 200
            body = ok.json()
            assert body["count"] == 2
            assert body["items"][0]["category"] == "Porções"
            assert len(body["items"][0]["options"]) == 2
    finally:
        ai_service.client = original_client


@pytest.mark.asyncio
async def test_tts_endpoint_and_audio_reply_config(monkeypatch):
    import app.main as main_mod

    async def fake_tts(text: str, voice: str = "pt-BR-FranciscaNeural") -> bytes:
        assert "Picanha" in text
        return b"ID3fake-mp3-audio-bytes"

    monkeypatch.setattr(main_mod, "synthesize_speech_mp3", fake_tts)

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Endpoint /api/tts retorna MP3 para o botão Ouvir do chat
        tts_res = await client.post(
            "/api/tts",
            json={"text": "A **Picanha simples** custa R$ 55,00!"},
        )
        assert tts_res.status_code == 200
        assert tts_res.headers["content-type"].startswith("audio/mpeg")
        assert tts_res.content == b"ID3fake-mp3-audio-bytes"

        # 2. Configuração multi-tenant whatsapp_audio_reply_mode persiste no Admin
        login = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        token = login.json()["access_token"]
        cfg = await client.put(
            "/api/companies/loja-a/whatsapp/config",
            headers={"Authorization": f"Bearer {token}"},
            json={"whatsapp_audio_reply_mode": "when_audio"},
        )
        assert cfg.status_code == 200
        assert cfg.json()["whatsapp_audio_reply_mode"] == "when_audio"


@pytest.mark.asyncio
async def test_leads_capture_and_admin_only_access():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Qualquer visitante pode solicitar 15 dias grátis pela Landing Page
        create = await client.post(
            "/api/leads",
            json={
                "name": "Carlos",
                "business_name": "Pizzaria do Carlos",
                "whatsapp": "(65) 99988-7766",
                "city": "Cuiabá - MT",
                "segment": "Pizzaria",
                "notes": "Quero testar o WhatsApp IA",
            },
        )
        assert create.status_code == 201
        lead_id = create.json()["id"]
        assert create.json()["status"] == "novo"

        # 2. Dono de loja comum NÃO pode listar interessados da CiberCosmos IA -> 403
        login_owner = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        owner_token = login_owner.json()["access_token"]
        forb = await client.get(
            "/api/leads",
            headers={"Authorization": f"Bearer {owner_token}"},
        )
        assert forb.status_code == 403

        # 3. Super-Admin lista, atualiza status e exclui interessado
        login_admin = await client.post(
            "/api/auth/login",
            data={"username": "admin@test.com", "password": "admin123"},
        )
        admin_token = login_admin.json()["access_token"]
        listed = await client.get(
            "/api/leads",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert listed.status_code == 200
        assert any(l["id"] == lead_id for l in listed.json())

        upd = await client.put(
            f"/api/leads/{lead_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"status": "cliente"},
        )
        assert upd.status_code == 200
        assert upd.json()["status"] == "cliente"

        rem = await client.delete(
            f"/api/leads/{lead_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert rem.status_code == 200
        assert rem.json()["deleted"] is True

        # 4. Consultor Virtual IA da página comercial responde perguntas sobre a CiberCosmos IA
        chat_res = await client.post(
            "/api/sales-chat",
            json={"message": "Quanto custa a CiberCosmos IA?", "history": []},
        )
        assert chat_res.status_code == 200
        assert isinstance(chat_res.json().get("reply"), str)
        assert len(chat_res.json()["reply"]) > 10


@pytest.mark.asyncio
async def test_dynamic_delivery_time_estimate_and_default_fallback():
    from app.services.ai_service import build_company_context, resolve_delivery_time
    from types import SimpleNamespace

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        token = login.json()["access_token"]

        # 1. Controle de movimento DESATIVADO -> usa o prazo padrão mínimo a máximo ("20 a 120 min")
        r1 = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {token}"},
            json={"delivery_time_estimate": "", "delivery_time_default": "20 a 120 min"},
        )
        assert r1.status_code == 200
        assert r1.json()["effective_delivery_time"] == "20 a 120 min"

        # 2. Balconista seleciona faixa em 1 clique -> prevalece o tempo atual ("60 a 90 min")
        r2 = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {token}"},
            json={"delivery_time_estimate": "60 a 90 min"},
        )
        assert r2.status_code == 200
        assert r2.json()["effective_delivery_time"] == "60 a 90 min"

        # 3. Modo automático pela fila calcula faixas corretamente + contexto da IA recebe o prazo
        fake_auto = SimpleNamespace(
            name="Espetos", tagline="", is_open=True, closed_message="",
            hours="17h-00h", phone="", address="", section_title="Cardápio",
            menu_note="", ai_prompt_context="", services=[],
            delivery_time_estimate="auto", delivery_time_default="20 a 120 min",
        )
        assert resolve_delivery_time(fake_auto, open_orders_count=1) == "20 a 40 min"
        assert resolve_delivery_time(fake_auto, open_orders_count=4) == "40 a 60 min"
        assert resolve_delivery_time(fake_auto, open_orders_count=8) == "60 a 90 min"
        assert resolve_delivery_time(fake_auto, open_orders_count=12) == "90 a 120 min"
        ctx = build_company_context(fake_auto, effective_delivery_time="40 a 60 min")
        assert "40 a 60 min" in ctx


@pytest.mark.asyncio
async def test_resume_and_continue_ai_and_manual_order():
    from app.services.ai_service import ai_service

    original_client = ai_service.client
    ai_service.client = None
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            login = await client.post(
                "/api/auth/login",
                data={"username": "donoa@test.com", "password": "dono123"},
            )
            token = login.json()["access_token"]

            # 1. Pedido manual pelo balcão/dono funciona mesmo com vários envios seguidos
            man = await client.post(
                "/api/companies/loja-a/orders/manual",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "customer_name": "Cliente Balcão",
                    "customer_phone": "65999990000",
                    "source": "balcao",
                    "delivery_type": "Entrega",
                    "address": "Motel Exemplo, Quarto 5",
                    "payment_method": "Pix",
                    "items_text": "• 1x Picanha Completo\n• Taxa entrega: R$ 15,00",
                    "total_display": "R$ 85,00",
                },
            )
            assert man.status_code == 201
            assert man.json()["status"] == "novo"
            assert man.json()["source"] == "balcao"

            # 2. Cria conversa pausada após intervenção humana e chama resume-and-continue
            sim = await client.post(
                "/api/companies/loja-a/whatsapp/simulate",
                headers={"Authorization": f"Bearer {token}"},
                json={
                    "customer_phone": "5565988881111",
                    "customer_name": "Lucas",
                    "message": "Quero 1 picanha no Motel X",
                },
            )
            conv_id = sim.json()["conversation_id"]
            await client.post(
                f"/api/companies/loja-a/whatsapp/conversations/{conv_id}/reply",
                headers={"Authorization": f"Bearer {token}"},
                json={"text": "Pro Motel X a taxa de entrega é R$ 15,00!"},
            )
            resumed = await client.post(
                f"/api/companies/loja-a/whatsapp/conversations/{conv_id}/resume-and-continue",
                headers={"Authorization": f"Bearer {token}"},
            )
            assert resumed.status_code == 200
            assert resumed.json()["resumed"] is True
            assert resumed.json()["is_ai_paused"] is False
            assert len(resumed.json()["reply"]) > 5
    finally:
        ai_service.client = original_client


@pytest.mark.asyncio
async def test_subscription_trial_suspend_and_renew():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login_owner = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        owner_token = login_owner.json()["access_token"]

        login_admin = await client.post(
            "/api/auth/login",
            data={"username": "admin@test.com", "password": "admin123"},
        )
        admin_token = login_admin.json()["access_token"]

        # 1. Dono da loja NÃO pode alterar sua própria assinatura -> 403
        forb = await client.post(
            "/api/companies/loja-a/subscription",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"action": "set_unlimited"},
        )
        assert forb.status_code == 403

        # 2. Super-Admin ativa Teste Grátis de 15 dias
        trial = await client.post(
            "/api/companies/loja-a/subscription",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"action": "trial_15"},
        )
        assert trial.status_code == 200
        assert trial.json()["subscription_status"] == "trial"
        assert trial.json()["subscription_days_left"] == 15
        assert trial.json()["is_subscription_blocked"] is False

        # 3. Super-Admin suspende -> bloqueia pedidos online (403) e pausa chat/WhatsApp IA
        susp = await client.post(
            "/api/companies/loja-a/subscription",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"action": "suspend"},
        )
        assert susp.status_code == 200
        assert susp.json()["is_subscription_blocked"] is True

        blocked_order = await client.post(
            "/api/companies/loja-a/orders",
            json={
                "customer_name": "Teste Bloqueado",
                "delivery_type": "Retirada",
                "address": "",
                "payment_method": "Pix",
                "items_text": "1x Item",
                "total_display": "R$ 10,00",
            },
        )
        assert blocked_order.status_code == 403

        blocked_chat = await client.post(
            "/api/companies/loja-a/chat",
            json={"message": "Oi, tem espeto?", "history": []},
        )
        assert blocked_chat.status_code == 200
        assert "pausado" in blocked_chat.json()["reply"].lower()

        # 4. Super-Admin renova +30 dias pagos -> libera tudo imediatamente
        renew = await client.post(
            "/api/companies/loja-a/subscription",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"action": "add_30"},
        )
        assert renew.status_code == 200
        assert renew.json()["subscription_status"] == "active"
        assert renew.json()["is_subscription_blocked"] is False
        assert renew.json()["subscription_days_left"] >= 29

        # 5. Volta para cortesia ilimitada ao final do teste
        unlim = await client.post(
            "/api/companies/loja-a/subscription",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"action": "set_unlimited"},
        )
        assert unlim.status_code == 200
        assert unlim.json()["subscription_expires_at"] is None
        assert unlim.json()["is_subscription_blocked"] is False


@pytest.mark.asyncio
async def test_vip_customer_memory_from_last_order():
    from app.services.ai_service import build_company_context, fetch_customer_last_order
    from types import SimpleNamespace

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        token = login.json()["access_token"]

        # Cria um pedido anterior para o cliente VIP 65991234567
        man = await client.post(
            "/api/companies/loja-a/orders/manual",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "customer_name": "Roberto VIP",
                "customer_phone": "(65) 99123-4567",
                "source": "whatsapp",
                "delivery_type": "Entrega",
                "address": "Av. Brasil, 500 - Centro | GPS: https://maps.google.com/?q=-15.6,-56.0",
                "payment_method": "Cartão",
                "items_text": "• 1x Picanha Completo\n• 1x Suco de Laranja",
                "total_display": "R$ 99,00",
            },
        )
        assert man.status_code == 201
        company_id = man.json()["company_id"]

    # Mesmo buscando com DDI 55 (como vem da Evolution API), encontra o último pedido!
    async with TestSessionLocal() as session:
        last_ord = await fetch_customer_last_order(session, company_id, "5565991234567")
        assert last_ord is not None
        assert last_ord["customer_name"] == "Roberto VIP"
        assert "Av. Brasil, 500" in last_ord["address"]
        assert last_ord["payment_method"] == "Cartão"

        fake_co = SimpleNamespace(
            slug="loja-a", name="Espetos", tagline="", is_open=True, closed_message="",
            hours="18h-22h40", phone="", address="", section_title="Cardápio",
            menu_note="", ai_prompt_context="", services=[],
        )
        ctx = build_company_context(fake_co, customer_last_order=last_ord)
        assert "MEMÓRIA VIP DESTE CLIENTE" in ctx
        assert "Roberto VIP" in ctx
        assert "Picanha Completo" in ctx
        assert "Av. Brasil, 500" in ctx


@pytest.mark.asyncio
async def test_cash_order_requires_change_question_before_creating(monkeypatch):
    from app.services.ai_service import ai_service

    async def fake_generate_whatsapp_reply(**kwargs):
        return {
            "reply": "Pedido confirmado!",
            "transcript": "",
            "handoff_to_human": False,
            "create_order": {
                "customer_name": "Cliente Dinheiro",
                "delivery_type": "Entrega",
                "address": "Rua A, 562",
                "payment_method": "Dinheiro",
                "items_text": "• 1x Filé Mignon Completo (R$ 43,00)",
                "total_display": "R$ 51,00",
            },
        }

    monkeypatch.setattr(ai_service, "generate_whatsapp_reply", fake_generate_whatsapp_reply)

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        token = login.json()["access_token"]

        # 1. Cliente diz "562, dinheiro" sem falar troco -> trava em código intercepta e pergunta troco!
        r1 = await client.post(
            "/api/companies/loja-a/whatsapp/simulate",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "customer_phone": "5565997776666",
                "customer_name": "Cliente Dinheiro",
                "message": "562, dinheiro",
            },
        )
        assert r1.status_code == 200
        assert r1.json()["created_order"] is None
        assert "troco" in r1.json()["reply"].lower()

        # 2. Cliente responde "para 100" -> agora libera e cria o pedido!
        r2 = await client.post(
            "/api/companies/loja-a/whatsapp/simulate",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "customer_phone": "5565997776666",
                "customer_name": "Cliente Dinheiro",
                "message": "troco para 100",
            },
        )
        assert r2.status_code == 200
        assert r2.json()["created_order"] is not None


@pytest.mark.asyncio
async def test_auto_hours_schedule_optional_and_midnight_crossover():
    from datetime import datetime, timezone
    from types import SimpleNamespace
    from app.models import evaluate_company_open_state

    # 1. Testes unitários de fuso horário (Cuiabá UTC-4) e virada de meia-noite
    schedule = {
        "mon": {"enabled": False, "open": "18:00", "close": "22:40"},
        "tue": {"enabled": True, "open": "18:00", "close": "22:40"},
        "fri": {"enabled": True, "open": "18:00", "close": "01:00"},
        "sat": {"enabled": False, "open": "18:00", "close": "22:40"},
    }
    comp = SimpleNamespace(
        is_open=True,
        auto_hours_enabled=True,
        auto_hours_timezone="America/Cuiaba",
        auto_hours_schedule=schedule,
    )
    # Terça 2026-12-22 23:00 UTC = Terça 19:00 em Cuiabá (UTC-4) -> ABERTA
    is_open, note = evaluate_company_open_state(comp, datetime(2026, 12, 22, 23, 0, tzinfo=timezone.utc))
    assert is_open is True
    assert "22:40" in note

    # Terça 2026-12-22 19:00 UTC = Terça 15:00 em Cuiabá -> FECHADA (abre hoje às 18:00)
    is_open, note = evaluate_company_open_state(comp, datetime(2026, 12, 22, 19, 0, tzinfo=timezone.utc))
    assert is_open is False
    assert "hoje às 18:00" in note

    # Sábado 2026-12-26 04:30 UTC = Sábado 00:30 em Cuiabá -> ainda ABERTA pela janela de Sexta 18:00->01:00!
    is_open, note = evaluate_company_open_state(comp, datetime(2026, 12, 26, 4, 30, tzinfo=timezone.utc))
    assert is_open is True
    assert "01:00" in note

    # Fechamento manual (is_open=False) vence o horário automático
    comp.is_open = False
    is_open, note = evaluate_company_open_state(comp, datetime(2026, 12, 22, 23, 0, tzinfo=timezone.utc))
    assert is_open is False
    assert "manualmente" in note

    # Desativado (auto_hours_enabled=False) -> volta ao modo 100% manual
    comp.is_open = True
    comp.auto_hours_enabled = False
    is_open, _ = evaluate_company_open_state(comp, datetime(2026, 12, 22, 19, 0, tzinfo=timezone.utc))
    assert is_open is True

    # 2. Teste de persistência via API (ativando e desativando na empresa)
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        token = login.json()["access_token"]

        # Salva todos os dias desativados + auto_hours_enabled=True -> deve fechar pedidos web
        all_off = {d: {"enabled": False, "open": "18:00", "close": "22:40"} for d in ("mon", "tue", "wed", "thu", "fri", "sat", "sun")}
        upd = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "is_open": True,
                "auto_hours_enabled": True,
                "auto_hours_timezone": "America/Cuiaba",
                "auto_hours_schedule": all_off,
            },
        )
        assert upd.status_code == 200
        data = upd.json()
        assert data["auto_hours_enabled"] is True
        assert data["effective_is_open"] is False

        # Desativa auto_hours_enabled -> volta a ficar aberta imediatamente
        upd2 = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {token}"},
            json={"auto_hours_enabled": False},
        )
        assert upd2.status_code == 200
        assert upd2.json()["auto_hours_enabled"] is False
        assert upd2.json()["effective_is_open"] is True


@pytest.mark.asyncio
async def test_clinic_mode_team_appointments_slot_conflict_and_whatsapp_booking(monkeypatch):
    from app.services.ai_service import ai_service

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login = await client.post(
            "/api/auth/login",
            data={"username": "admin@test.com", "password": "admin123"},
        )
        admin_token = login.json()["access_token"]

        # 1. Cria Clínica Modelo com Equipe, Convênios e Agenda de 30 min
        create_res = await client.post(
            "/api/companies/",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "slug": "clinica-teste",
                "name": "Clínica Vida Plena",
                "tagline": "Consultas e Exames",
                "business_type": "clinic",
                "booking_slot_minutes": 30,
                "insurance_plans": "Particular, Unimed, Pax",
                "team_members": [
                    {
                        "name": "Dr. Rafael Mendes",
                        "specialty": "Clínico Geral",
                        "registration": "CRM-MT 10452",
                        "schedule_note": "Seg a Sex 08h-17h",
                        "bio": "Experiência em saúde da família.",
                        "is_active": True,
                    },
                    {
                        "name": "Dra. Camila Santana",
                        "specialty": "Ginecologia",
                        "registration": "CRM-MT 11890",
                        "schedule_note": "Sextas e sábados das 09:00 às 17:00",
                        "is_active": True,
                    },
                ],
                "services": [
                    {"title": "Consulta Clínico Geral", "category": "Consultas", "price": "R$ 160,00"}
                ],
            },
        )
        assert create_res.status_code == 201
        comp_data = create_res.json()
        assert comp_data["business_type"] == "clinic"
        assert len(comp_data["team_members"]) == 2
        assert "Unimed" in comp_data["insurance_plans"]

        # 2. Horários livres numa quarta-feira futura (2027-01-06)
        slots_res = await client.get(
            "/api/companies/clinica-teste/appointments/slots",
            params={"date": "2027-01-06", "professional": "Dr. Rafael Mendes"},
        )
        assert slots_res.status_code == 200
        assert slots_res.json()["closed_day"] is False
        assert "09:00" in slots_res.json()["available_slots"]
        assert "16:30" in slots_res.json()["available_slots"]
        assert "17:30" not in slots_res.json()["available_slots"]

        # 2b. Dra. Camila só atende Sextas e Sábados das 09:00 às 17:00 -> na Quarta (2027-01-06) deve fechar e na Sexta (2027-01-08) liberar 09:00..16:30!
        slots_camila_wed = await client.get(
            "/api/companies/clinica-teste/appointments/slots",
            params={"date": "2027-01-06", "professional": "Dra. Camila Santana"},
        )
        assert slots_camila_wed.status_code == 200
        assert slots_camila_wed.json()["closed_day"] is True
        assert "Dra. Camila Santana" in slots_camila_wed.json()["schedule_reason"]

        slots_camila_fri = await client.get(
            "/api/companies/clinica-teste/appointments/slots",
            params={"date": "2027-01-08", "professional": "Dra. Camila Santana"},
        )
        assert slots_camila_fri.status_code == 200
        assert slots_camila_fri.json()["closed_day"] is False
        assert slots_camila_fri.json()["available_slots"][0] == "09:00"
        assert slots_camila_fri.json()["available_slots"][-1] == "16:30"

        # 3. Agendamento público às 09:00 com Dr. Rafael -> 201
        b1 = await client.post(
            "/api/companies/clinica-teste/appointments",
            json={
                "patient_name": "Maria Silva",
                "patient_phone": "65999990001",
                "service_title": "Consulta Clínico Geral",
                "professional_name": "Dr. Rafael Mendes",
                "appointment_date": "2027-01-06",
                "appointment_time": "09:00",
                "insurance_plan": "Unimed",
            },
        )
        assert b1.status_code == 201
        appt_id = b1.json()["id"]

        # 4. Conflito no mesmo horário com o mesmo médico -> 409 Conflict!
        b_conflict = await client.post(
            "/api/companies/clinica-teste/appointments",
            json={
                "patient_name": "João Duplicado",
                "patient_phone": "65999990002",
                "service_title": "Consulta Clínico Geral",
                "professional_name": "Dr. Rafael Mendes",
                "appointment_date": "2027-01-06",
                "appointment_time": "09:00",
            },
        )
        assert b_conflict.status_code == 409

        # 4b. Agendamento público sem telefone válido com DDD -> 400 Bad Request!
        b_no_phone = await client.post(
            "/api/companies/clinica-teste/appointments",
            json={
                "patient_name": "Sem Telefone",
                "patient_phone": "123",
                "service_title": "Consulta Clínico Geral",
                "professional_name": "Dr. Rafael Mendes",
                "appointment_date": "2027-01-06",
                "appointment_time": "10:30",
            },
        )
        assert b_no_phone.status_code == 400

        # 5. Mesmo horário com OUTRA especialista (Dra. Camila) -> permitido (201)!
        b_other_doc = await client.post(
            "/api/companies/clinica-teste/appointments",
            json={
                "patient_name": "Ana Souza",
                "patient_phone": "65999990003",
                "service_title": "Consulta Ginecologia",
                "professional_name": "Dra. Camila Santana",
                "appointment_date": "2027-01-06",
                "appointment_time": "09:00",
            },
        )
        assert b_other_doc.status_code == 201

        # 6. WhatsApp IA no modo clínica cria agendamento automaticamente no horário livre 10:00
        async def fake_clinic_ai(*args, **kwargs):
            assert kwargs.get("business_type") == "clinic"
            return {
                "reply": "Agendamento confirmado para 10:00!",
                "transcript": "",
                "handoff_to_human": False,
                "create_order": None,
                "create_appointment": {
                    "patient_name": "Carlos WhatsApp",
                    "service_title": "Consulta Clínico Geral",
                    "professional_name": "Dr. Rafael Mendes",
                    "appointment_date": "2027-01-06",
                    "appointment_time": "10:00",
                    "insurance_plan": "Particular",
                    "notes": "Pelo WhatsApp",
                },
            }

        monkeypatch.setattr(ai_service, "generate_whatsapp_reply", fake_clinic_ai)
        sim = await client.post(
            "/api/companies/clinica-teste/whatsapp/simulate",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "customer_phone": "5565998887777",
                "customer_name": "Carlos WhatsApp",
                "message": "Pode confirmar às 10h com Dr. Rafael",
            },
        )
        assert sim.status_code == 200
        assert sim.json()["created_appointment"] is not None
        assert sim.json()["created_appointment"]["appointment_time"] == "10:00"

        # 7. Atualiza status e exclui agendamento
        st = await client.put(
            f"/api/appointments/{appt_id}/status",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"status": "confirmado"},
        )
        assert st.status_code == 200
        assert st.json()["status"] == "confirmado"

        dl = await client.delete(
            f"/api/appointments/{appt_id}",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert dl.status_code == 204


@pytest.mark.asyncio
async def test_exam_request_photo_reader_and_whatsapp_image_simulation():
    from app.services.ai_service import ai_service

    original_client = ai_service.client
    ai_service.client = None
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Paciente envia foto da guia do SUS no agendamento online (público)
            read_res = await client.post(
                "/api/companies/clinica-teste/appointments/read-exam-photo",
                files={"file": ("guia_sus.jpg", b"\xff\xd8\xfffakeguia", "image/jpeg")},
            )
            assert read_res.status_code == 200
            body = read_res.json()
            assert len(body["exams"]) >= 1
            assert body["attachment_url"].startswith("/uploads/") or body["attachment_url"].startswith("https://")
            assert "jejum" in body["fasting_note"].lower()

            # 2. Agendamento salva o attachment_url da guia para a recepção conferir
            book_res = await client.post(
                "/api/companies/clinica-teste/appointments",
                json={
                    "patient_name": "José da Guia SUS",
                    "patient_phone": "65999991111",
                    "service_title": body["matched_service"],
                    "appointment_date": "2027-01-07",
                    "appointment_time": "10:30",
                    "notes": "Exames da guia médica",
                    "attachment_url": body["attachment_url"],
                },
            )
            assert book_res.status_code == 201
            assert book_res.json()["attachment_url"] == body["attachment_url"]

            # 3. Simulador de WhatsApp recebendo foto da guia
            login = await client.post(
                "/api/auth/login",
                data={"username": "admin@test.com", "password": "admin123"},
            )
            admin_token = login.json()["access_token"]
            wa_img = await client.post(
                "/api/companies/clinica-teste/whatsapp/simulate-image",
                headers={"Authorization": f"Bearer {admin_token}"},
                data={
                    "customer_phone": "5565995554444",
                    "customer_name": "Paciente Foto",
                    "caption": "Não sei ler o nome dos exames",
                },
                files={"file": ("guia_sus.jpg", b"\xff\xd8\xfffakeguia", "image/jpeg")},
            )
            assert wa_img.status_code == 200
            assert wa_img.json()["handled"] is True
            assert "foto" in wa_img.json()["reply"].lower() or "guia" in wa_img.json()["reply"].lower()
    finally:
        ai_service.client = original_client


@pytest.mark.asyncio
async def test_layout_style_update_and_business_type_locked_to_admin():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        owner_login = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        owner_token = owner_login.json()["access_token"]

        admin_login = await client.post(
            "/api/auth/login",
            data={"username": "admin@test.com", "password": "admin123"},
        )
        admin_token = admin_login.json()["access_token"]

        # Dono pode trocar o layout visual livremente, mas NÃO pode alterar business_type nem avatar VIP
        owner_upd = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={
                "layout_style": "hero_cover",
                "business_type": "clinic",
                "ai_avatar_name": "Hack",
                "ai_avatar_url": "https://evil.test/a.jpg",
            },
        )
        assert owner_upd.status_code == 200
        owner_body = owner_upd.json()
        assert owner_body["layout_style"] == "hero_cover"
        assert owner_body["business_type"] == "delivery"
        assert owner_body["ai_avatar_name"] == ""
        assert owner_body["ai_avatar_url"] == ""

        # Layout inválido cai no fallback seguro "classic"
        bad_layout = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"layout_style": "layout-inexistente"},
        )
        assert bad_layout.status_code == 200
        assert bad_layout.json()["layout_style"] == "classic"

        # Super-Admin consegue alterar business_type, escolher layout e configurar Avatar VIP da IA
        admin_upd = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "business_type": "retail",
                "layout_style": "editorial",
                "ai_avatar_name": "Clara",
                "ai_avatar_url": "https://cdn.example.com/clara.jpg",
            },
        )
        assert admin_upd.status_code == 200
        assert admin_upd.json()["business_type"] == "retail"
        assert admin_upd.json()["layout_style"] == "editorial"
        assert admin_upd.json()["ai_avatar_name"] == "Clara"
        assert admin_upd.json()["ai_avatar_url"] == "https://cdn.example.com/clara.jpg"

        # Restaura loja-a para delivery
        restore = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={"business_type": "delivery", "layout_style": "classic"},
        )
        assert restore.status_code == 200


@pytest.mark.asyncio
async def test_workshop_mode_booking_photo_and_whatsapp_ai():
    from app.services.ai_service import ai_service

    original_client = ai_service.client
    ai_service.client = None
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            admin_login = await client.post(
                "/api/auth/login",
                data={"username": "admin@test.com", "password": "admin123"},
            )
            admin_token = admin_login.json()["access_token"]

            # 1. Cria Oficina / Auto Center (business_type="workshop")
            created = await client.post(
                "/api/companies/",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={
                    "slug": "oficina-teste",
                    "name": "Auto Center Teste",
                    "business_type": "workshop",
                    "booking_slot_minutes": 60,
                    "insurance_plans": "Flex, Caminhonetes Diesel",
                    "services": [
                        {"title": "Alinhamento 3D + Balanceamento", "category": "Suspensão", "price": "R$ 120,00"},
                        {"title": "Diagnóstico com Scanner Automotivo (OBD-II)", "category": "Diagnóstico", "price": "R$ 110,00"},
                    ],
                },
            )
            assert created.status_code == 201
            assert created.json()["business_type"] == "workshop"

            # 2. Envia foto de luz no painel pelo agendamento online -> IA analisa no modo oficina
            photo_res = await client.post(
                "/api/companies/oficina-teste/appointments/read-exam-photo",
                files={"file": ("painel.jpg", b"\xff\xd8\xfffakepainel", "image/jpeg")},
            )
            assert photo_res.status_code == 200
            pbody = photo_res.json()
            assert any("painel" in x.lower() or "inje" in x.lower() for x in pbody["exams"])
            assert pbody["attachment_url"].startswith("/uploads/") or pbody["attachment_url"].startswith("https://")

            # 3. Agenda veículo salvando modelo/placa em insurance_plan + foto anexa
            book = await client.post(
                "/api/companies/oficina-teste/appointments",
                json={
                    "patient_name": "Marcos Motorista",
                    "patient_phone": "65999887766",
                    "service_title": "Diagnóstico com Scanner Automotivo (OBD-II)",
                    "appointment_date": "2027-01-08",
                    "appointment_time": "09:00",
                    "insurance_plan": "Hilux 2021 Diesel • ABC-1D23",
                    "notes": "Luz de injeção acesa",
                    "attachment_url": pbody["attachment_url"],
                },
            )
            assert book.status_code == 201
            assert book.json()["insurance_plan"] == "Hilux 2021 Diesel • ABC-1D23"

            # 4. Simulador de WhatsApp recebendo foto do painel na oficina
            wa_img = await client.post(
                "/api/companies/oficina-teste/whatsapp/simulate-image",
                headers={"Authorization": f"Bearer {admin_token}"},
                data={
                    "customer_phone": "5565991112222",
                    "customer_name": "Motorista Zap",
                    "caption": "Acendeu essa luz no painel",
                },
                files={"file": ("painel.jpg", b"\xff\xd8\xfffakepainel", "image/jpeg")},
            )
            assert wa_img.status_code == 200
            assert wa_img.json()["handled"] is True
            assert "veículo" in wa_img.json()["reply"].lower() or "painel" in wa_img.json()["reply"].lower()

            # 5. Mudar status para 'concluido' dispara notificação automática de "PRONTO PARA RETIRADA" no WhatsApp!
            await client.put(
                "/api/companies/oficina-teste/whatsapp/config",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={"whatsapp_enabled": True, "whatsapp_provider": "simulator"},
            )
            appt_id = book.json()["id"]
            done_res = await client.put(
                f"/api/appointments/{appt_id}/status",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={"status": "concluido"},
            )
            assert done_res.status_code == 200
            convs_res = await client.get(
                "/api/companies/oficina-teste/whatsapp/conversations",
                headers={"Authorization": f"Bearer {admin_token}"},
            )
            assert convs_res.status_code == 200
            driver_conv = next(
                (c for c in convs_res.json() if "999887766" in (c.get("customer_phone") or "")),
                None,
            )
            assert driver_conv is not None
            msgs_res = await client.get(
                f"/api/companies/oficina-teste/whatsapp/conversations/{driver_conv['id']}/messages",
                headers={"Authorization": f"Bearer {admin_token}"},
            )
            assert msgs_res.status_code == 200
            assert any(
                m["sender"] == "system" and "PRONTO PARA RETIRADA" in m["text"]
                for m in msgs_res.json()
            )

            # 6. Cria dono da oficina e valida o relatório dedicado de Agenda / Oficina
            async with TestSessionLocal() as sess:
                sess.add(
                    User(
                        email="dono_oficina@test.com",
                        hashed_password=get_password_hash("oficina123"),
                        role="owner",
                        company_id=created.json()["id"],
                    )
                )
                await sess.commit()
            ow_login = await client.post(
                "/api/auth/login",
                data={"username": "dono_oficina@test.com", "password": "oficina123"},
            )
            ow_token = ow_login.json()["access_token"]
            rep_w = await client.get(
                "/api/companies/oficina-teste/reports?days=30",
                headers={"Authorization": f"Bearer {ow_token}"},
            )
            assert rep_w.status_code == 200
            rbody = rep_w.json()
            assert rbody["business_type"] == "workshop"
            assert rbody["appointments_report"]["total_appointments"] >= 1
            assert rbody["appointments_report"]["completed_appointments"] >= 1
            assert rbody["appointments_report"]["with_photo_attachment"] >= 1
    finally:
        ai_service.client = original_client


@pytest.mark.asyncio
async def test_customers_crm_privacy_and_deduplication():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Super-Admin NÃO pode ver a base de clientes (CRM) de uma empresa -> 403
        login_admin = await client.post(
            "/api/auth/login",
            data={"username": "admin@test.com", "password": "admin123"},
        )
        admin_token = login_admin.json()["access_token"]
        forb = await client.get(
            "/api/companies/loja-a/customers",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert forb.status_code == 403

        # 2. Cria 2 pedidos para o mesmo telefone com formatações diferentes (55 vs sem 55)
        for idx, phone_fmt in enumerate(["(65) 98765-4321", "5565987654321"]):
            p = await client.post(
                "/api/companies/loja-a/orders",
                headers={"X-Forwarded-For": f"10.22.0.{idx + 1}"},
                json={
                    "customer_name": "Fernanda Lima",
                    "customer_phone": phone_fmt,
                    "delivery_type": "Entrega",
                    "address": "Rua das Flores, 50 - Centro",
                    "payment_method": "Pix",
                    "items_text": "1x Espeto Completo (R$ 40,00)",
                    "total_display": "R$ 40,00",
                },
            )
            assert p.status_code == 201

        # 3. Dono da loja acessa o CRM e vê Fernanda unificada como cliente VIP (2 pedidos, R$ 80,00)
        login_owner = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        owner_token = login_owner.json()["access_token"]
        crm = await client.get(
            "/api/companies/loja-a/customers",
            headers={"Authorization": f"Bearer {owner_token}"},
        )
        assert crm.status_code == 200
        body = crm.json()
        assert body["summary"]["total_customers"] >= 1
        assert body["summary"]["recurring_customers"] >= 1
        fernanda = next(
            (c for c in body["customers"] if "Fernanda" in c["name"]),
            None,
        )
        assert fernanda is not None
        assert fernanda["orders_count"] == 2
        assert fernanda["interactions_count"] == 2
        assert fernanda["total_spent"] == 80.0
        assert "Centro" in fernanda["extra_info"]


@pytest.mark.asyncio
async def test_dynamic_company_pwa_manifest():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        res = await client.get("/api/companies/loja-a/manifest.webmanifest")
        assert res.status_code == 200
        assert "application/manifest+json" in res.headers["content-type"]
        data = res.json()
        assert data["display"] == "standalone"
        assert data["start_url"] == "/loja/loja-a"
        assert len(data["icons"]) >= 2


@pytest.mark.asyncio
async def test_vip_avatar_video_locked_to_super_admin():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # 1. Dono comum tenta ativar vídeo VIP no próprio cadastro -> ignorado pelo backend!
        login_owner = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        owner_token = login_owner.json()["access_token"]
        owner_put = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={
                "ai_avatar_name": "Tentativa",
                "ai_avatar_video_url": "https://cdn.example.com/hack.mp4",
                "tv_ticker_text": "Wi-Fi: LojaA_5G • Aceitamos Pix!",
            },
        )
        assert owner_put.status_code == 200
        assert owner_put.json()["ai_avatar_video_url"] == ""
        assert owner_put.json()["tv_ticker_text"] == "Wi-Fi: LojaA_5G • Aceitamos Pix!"

        # 2. Super-Admin libera o Avatar VIP em vídeo -> salvo e retornado normalmente!
        login_admin = await client.post(
            "/api/auth/login",
            data={"username": "admin@test.com", "password": "admin123"},
        )
        admin_token = login_admin.json()["access_token"]
        admin_put = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {admin_token}"},
            json={
                "ai_avatar_name": "Clara",
                "ai_avatar_url": "/media/ayla-avatar.jpg",
                "ai_avatar_video_url": "/media/ayla-talking-loop.mp4",
            },
        )
        assert admin_put.status_code == 200
        assert admin_put.json()["ai_avatar_name"] == "Clara"
        assert admin_put.json()["ai_avatar_video_url"] == "/media/ayla-talking-loop.mp4"


@pytest.mark.asyncio
async def test_ayla_builder_updates_company_and_enforces_tenant_auth():
    from app.services.ai_service import ai_service

    original_client = ai_service.client
    ai_service.client = None
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # 1. Sem login -> 401
            unauth = await client.post(
                "/api/companies/loja-a/ai-builder",
                json={"message": "Muda pro modo escuro"},
            )
            assert unauth.status_code == 401

            # 2. Dono da loja-a pede para Ayla Construtora mudar tema, cor, layout e adicionar itens
            login_owner = await client.post(
                "/api/auth/login",
                data={"username": "donoa@test.com", "password": "dono123"},
            )
            owner_token = login_owner.json()["access_token"]
            res = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={
                    "message": "Muda pro modo escuro, cor âmbar, layout capa impacto e adiciona Picanha na Brasa R$ 79,90 e Suco Natural R$ 12",
                },
            )
            assert res.status_code == 200
            body = res.json()
            assert body["company"]["theme_mode"] == "dark"
            assert body["company"]["primary_color"] == "amber"
            assert body["company"]["layout_style"] == "hero_cover"
            assert len(body["applied_changes"]) >= 3
            titles = [s["title"] for s in body["company"]["services"]]
            assert any("Picanha" in t for t in titles)
            assert any("Suco Natural" in t for t in titles)

            # 3. Comando de voz/texto: "Ayla, fecha a loja agora" e depois "Ayla, abre a loja"
            close_res = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"message": "Ayla, fecha a loja agora!"},
            )
            assert close_res.status_code == 200
            assert close_res.json()["company"]["is_open"] is False

            open_res = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"message": "Ayla, abre a loja!"},
            )
            assert open_res.status_code == 200
            assert open_res.json()["company"]["is_open"] is True

            # 4. Comando "acabou a picanha" (pausa sem apagar!) e "ativa a picanha" (reativa!)
            pause_item = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"message": "Ayla, acabou a picanha!"},
            )
            assert pause_item.status_code == 200
            picanha_off = next(s for s in pause_item.json()["company"]["services"] if "Picanha" in s["title"])
            assert picanha_off["is_available"] is False

            reactivate_item = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"message": "Ayla, ativa a picanha de novo!"},
            )
            assert reactivate_item.status_code == 200
            picanha_on = next(s for s in reactivate_item.json()["company"]["services"] if "Picanha" in s["title"])
            assert picanha_on["is_available"] is True

            # 5. Superpoder: Alterar preço pontual ("muda o preço da Picanha para R$ 89,90")
            price_res = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"message": "Ayla, muda o preço da Picanha para R$ 89,90"},
            )
            assert price_res.status_code == 200
            picanha_p = next(s for s in price_res.json()["company"]["services"] if "Picanha" in s["title"])
            assert picanha_p["price"] == "R$ 89,90"

            # 6. Superpoder: Ayla Analista (dono vê vendas; Super-Admin recebe aviso de privacidade!)
            stats_owner = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"message": "Ayla, quanto eu vendi hoje?"},
            )
            assert stats_owner.status_code == 200
            assert "pedido" in stats_owner.json()["reply"].lower()

            login_admin = await client.post(
                "/api/auth/login",
                data={"username": "admin@test.com", "password": "admin123"},
            )
            admin_token = login_admin.json()["access_token"]
            stats_admin = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={"message": "Ayla, quanto eu vendi hoje?"},
            )
            assert stats_admin.status_code == 200
            assert "privado" in stats_admin.json()["reply"].lower()

            # 7. Superpoder: Ayla Criadora de Post pro Instagram & Status
            post_res = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"message": "Ayla, cria um post pro meu Instagram divulgando o cardápio"},
            )
            assert post_res.status_code == 200
            assert len(post_res.json()["marketing_copy"]) > 20
            assert "/loja/loja-a" in post_res.json()["marketing_copy"]

            # 8. Superpoder Visão: enviar foto do cardápio e foto de banner direto pra Ayla
            menu_img_res = await client.post(
                "/api/companies/loja-a/ai-builder/image",
                headers={"Authorization": f"Bearer {owner_token}"},
                data={"action": "menu", "instruction": "Cadastra esse cardápio"},
                files={"file": ("cardapio.jpg", b"\xff\xd8\xfffakejpg", "image/jpeg")},
            )
            assert menu_img_res.status_code == 200
            assert len(menu_img_res.json()["applied_changes"]) >= 1
            assert len(menu_img_res.json()["company"]["services"]) >= 2

            banner_img_res = await client.post(
                "/api/companies/loja-a/ai-builder/image",
                headers={"Authorization": f"Bearer {owner_token}"},
                data={"action": "banner", "instruction": "Coloca como banner"},
                files={"file": ("fachada.jpg", b"\xff\xd8\xfffakejpg", "image/jpeg")},
            )
            assert banner_img_res.status_code == 200
            assert banner_img_res.json()["company"]["banner_url"] != ""
    finally:
        ai_service.client = original_client


@pytest.mark.asyncio
async def test_dual_whatsapp_instances_routing(monkeypatch):
    from app.services.ai_service import ai_service
    from app.services.whatsapp_service import whatsapp_service

    original_client = ai_service.client
    ai_service.client = None
    captured_qr_instances = []

    async def fake_connect_qr(company, webhook_url="", instance_override=""):
        captured_qr_instances.append(instance_override)
        return {"ok": True, "instance": instance_override or company.slug, "qrcode_base64": "data:image/png;base64,AAA"}

    monkeypatch.setattr(whatsapp_service, "connect_evolution_qr", fake_connect_qr)

    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            login_owner = await client.post(
                "/api/auth/login",
                data={"username": "donoa@test.com", "password": "dono123"},
            )
            owner_token = login_owner.json()["access_token"]

            # 1. Gera QR Code do 2º número (slot=2) -> cria automaticamente instância 'loja-a-2'
            qr2 = await client.post(
                "/api/companies/loja-a/whatsapp/evolution/qrcode?slot=2",
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            assert qr2.status_code == 200
            assert qr2.json()["slot"] == 2
            assert captured_qr_instances[-1].endswith("-2")

            # 2. Webhook chegando pelo 2º número ('loja-a-2') responde pela MESMA instância 'loja-a-2'!
            evo2 = await client.post(
                "/api/whatsapp/webhook/evolution/loja-a",
                json={
                    "event": "messages.upsert",
                    "instance": captured_qr_instances[-1],
                    "data": {
                        "key": {"remoteJid": "5565998887766@s.whatsapp.net", "fromMe": False},
                        "pushName": "Cliente Fixo",
                        "message": {"conversation": "Olá, qual o horário?"},
                    },
                },
            )
            assert evo2.status_code == 200
            assert evo2.json()["handled"] is True
            assert evo2.json()["delivery"]["instance"] == captured_qr_instances[-1]
    finally:
        ai_service.client = original_client


@pytest.mark.asyncio
async def test_ayla_live_panel_ui_actions():
    from app.services.ai_service import ai_service

    original_client = ai_service.client
    ai_service.client = None
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            login_owner = await client.post(
                "/api/auth/login",
                data={"username": "donoa@test.com", "password": "dono123"},
            )
            owner_token = login_owner.json()["access_token"]

            # 1. Ligar Auto-Imprimir pelo comando de voz
            r_on = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"message": "Ayla, liga o botão de auto imprimir", "history": []},
            )
            assert r_on.status_code == 200
            assert r_on.json()["ui_actions"]["auto_print"] is True

            # 2. Desligar Auto-Imprimir + abrir aba de Pedidos + ativar som
            r_off = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"message": "desliga o auto-imprimir, ativa o som de pedidos e abre a aba de pedidos", "history": []},
            )
            assert r_off.status_code == 200
            ui = r_off.json()["ui_actions"]
            assert ui["auto_print"] is False
            assert ui["sound_alerts"] is True
            assert ui["open_tab"] == "orders"

            # 3. Ativar e Desativar a IA do WhatsApp da loja pelo comando da Ayla
            r_wa_on = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"message": "Ayla ativa a ia do zap", "history": []},
            )
            assert r_wa_on.status_code == 200
            cfg_on = await client.get(
                "/api/companies/loja-a/whatsapp/config",
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            assert cfg_on.status_code == 200
            assert cfg_on.json()["whatsapp_enabled"] is True

            r_wa_off = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"message": "ayla desativa a ia do zap", "history": []},
            )
            assert r_wa_off.status_code == 200
            cfg_off = await client.get(
                "/api/companies/loja-a/whatsapp/config",
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            assert cfg_off.status_code == 200
            assert cfg_off.json()["whatsapp_enabled"] is False

            # 4. Consulta de CRM privado (total de clientes/contatos + número de cliente específico)
            r_crm_tot = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"message": "quantos clientes no total?", "history": []},
            )
            assert r_crm_tot.status_code == 200
            assert "crm" in r_crm_tot.json()["reply"].lower()

            r_crm_phone = await client.post(
                "/api/companies/loja-a/ai-builder",
                headers={"Authorization": f"Bearer {owner_token}"},
                json={"message": "me passa o numero do Cliente Fixo", "history": []},
            )
            assert r_crm_phone.status_code == 200
            assert "5565998887766" in r_crm_phone.json()["reply"]
    finally:
        ai_service.client = original_client


@pytest.mark.asyncio
async def test_anti_trote_smart_shield_whatsapp_confirm_deny_and_timeout():
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import select
    from app.models import Order
    from app.routers.orders import _order_requests_by_ip

    _order_requests_by_ip.clear()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        login_owner = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        owner_token = login_owner.json()["access_token"]

        # 1. Ativa o modo Escudo Inteligente IA ('smart_shield') na loja-a (garantindo loja aberta)
        upd = await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"web_order_security_mode": "smart_shield", "is_open": True},
        )
        assert upd.status_code == 200
        assert upd.json()["web_order_security_mode"] == "smart_shield"
        assert upd.json()["require_prepaid_pix_web"] is False

        # 2. Cliente NOVO faz pedido pelo site -> cai em QUARENTENA ('aguardando_confirmacao') e dispara msg no Zap!
        o_new = await client.post(
            "/api/companies/loja-a/orders",
            json={
                "customer_name": "Lucas Novo",
                "customer_phone": "65981112222",
                "delivery_type": "Entrega",
                "address": "Rua das Flores, 150 - Centro",
                "payment_method": "Dinheiro",
                "items_text": "• 1x Espeto Picanha",
                "total_display": "R$ 45,00",
            },
        )
        assert o_new.status_code == 201
        o_new_data = o_new.json()
        assert o_new_data["status"] == "aguardando_confirmacao"
        assert "WhatsApp" in o_new_data["security_note"]
        new_order_id = o_new_data["id"]

        # 3. Mesmo com WhatsApp IA desligado (atendimento humano), responder 'SIM' confirma e libera para 'novo'!
        wa_confirm = await client.post(
            "/api/whatsapp/webhook/evolution/loja-a",
            json={
                "event": "messages.upsert",
                "data": {
                    "key": {"remoteJid": "5565981112222@s.whatsapp.net", "fromMe": False},
                    "pushName": "Lucas Novo",
                    "message": {"conversation": "SIM"},
                },
            },
        )
        assert wa_confirm.status_code == 200
        assert wa_confirm.json()["event_type"] == "order_confirmed"
        assert wa_confirm.json()["confirmed_order_id"] == new_order_id

        # 4. Agora que Lucas já tem pedido confirmado, o 2º pedido dele com endereço completo passa DIRETO ('novo')!
        o_ret = await client.post(
            "/api/companies/loja-a/orders",
            json={
                "customer_name": "Lucas Novo",
                "customer_phone": "65981112222",
                "delivery_type": "Entrega",
                "address": "Rua das Flores, 150 - Centro",
                "payment_method": "Cartão na entrega",
                "items_text": "• 1x Espeto Misto",
                "total_display": "R$ 30,00",
            },
        )
        assert o_ret.status_code == 201
        assert o_ret.json()["status"] == "novo"
        assert "verificado" in o_ret.json()["security_note"].lower()

        # 5. Trote: titular do número responde 'Não pedi' -> vai para 'descartado_seguranca'!
        _order_requests_by_ip.clear()
        o_trote = await client.post(
            "/api/companies/loja-a/orders",
            json={
                "customer_name": "Engraçadinho",
                "customer_phone": "65983334444",
                "delivery_type": "Entrega",
                "address": "Rua qualquer",
                "payment_method": "Dinheiro",
                "items_text": "• 5x Picanha",
                "total_display": "R$ 250,00",
            },
        )
        assert o_trote.status_code == 201
        assert o_trote.json()["status"] == "aguardando_confirmacao"
        trote_id = o_trote.json()["id"]

        wa_deny = await client.post(
            "/api/whatsapp/webhook/evolution/loja-a",
            json={
                "event": "messages.upsert",
                "data": {
                    "key": {"remoteJid": "5565983334444@s.whatsapp.net", "fromMe": False},
                    "pushName": "Titular Real",
                    "message": {"conversation": "Não pedi nada"},
                },
            },
        )
        assert wa_deny.status_code == 200
        assert wa_deny.json()["event_type"] == "order_discarded"
        assert wa_deny.json()["discarded_order_id"] == trote_id

        # 6. Auto-descarte após 15 min sem resposta no WhatsApp
        o_timeout = await client.post(
            "/api/companies/loja-a/orders",
            json={
                "customer_name": "Esqueceu de Confirmar",
                "customer_phone": "65985556666",
                "delivery_type": "Entrega",
                "address": "Av Brasil, 90",
                "payment_method": "Pix",
                "items_text": "• 1x Fraldinha",
                "total_display": "R$ 40,00",
            },
        )
        assert o_timeout.status_code == 201
        timeout_id = o_timeout.json()["id"]
        async with TestSessionLocal() as sess:
            res = await sess.execute(select(Order).where(Order.id == timeout_id))
            ord_obj = res.scalar_one()
            ord_obj.created_at = datetime.now(timezone.utc) - timedelta(minutes=20)
            await sess.commit()

        listed = await client.get(
            "/api/companies/loja-a/orders",
            headers={"Authorization": f"Bearer {owner_token}"},
        )
        assert listed.status_code == 200
        by_id = {o["id"]: o for o in listed.json()}
        assert by_id[timeout_id]["status"] == "descartado_seguranca"
        assert by_id[trote_id]["status"] == "descartado_seguranca"
        assert by_id[new_order_id]["status"] == "novo"

        # Restaura modo padrão na loja-a para não interferir em outros testes
        await client.put(
            "/api/companies/loja-a",
            headers={"Authorization": f"Bearer {owner_token}"},
            json={"web_order_security_mode": "none"},
        )


@pytest.mark.asyncio
async def test_ayla_desktop_https_bridge_security_and_live_commands(monkeypatch):
    import hashlib
    from app.routers import auth as auth_router

    monkeypatch.setenv("AYLA_DESKTOP_BRIDGE_KEY", "test-bridge-secret")
    bridge_key = hashlib.sha256(b"cibercosmos-ayla-desktop-bridge-v1:test-bridge-secret").hexdigest()
    auth_router._DESKTOP_BRIDGE_STATE["last_seen_at"] = 0.0
    auth_router._DESKTOP_BRIDGE_COMMANDS.clear()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        owner_login = await client.post(
            "/api/auth/login",
            data={"username": "donoa@test.com", "password": "dono123"},
        )
        owner_token = owner_login.json()["access_token"]

        admin_login = await client.post(
            "/api/auth/login",
            data={"username": "admin@test.com", "password": "admin123"},
        )
        admin_token = admin_login.json()["access_token"]

        # 1. Segurança: chave errada e lojista comum são bloqueados
        bad_key = await client.get(
            "/api/auth/desktop-bridge/status",
            headers={"X-Ayla-Bridge-Key": "chave-falsa"},
        )
        assert bad_key.status_code == 403

        owner_poll = await client.get(
            "/api/auth/desktop-bridge/poll",
            headers={"Authorization": f"Bearer {owner_token}"},
        )
        assert owner_poll.status_code == 403

        # 2. Antes do Super Admin abrir, status reporta desconectado
        st0 = await client.get(
            "/api/auth/desktop-bridge/status",
            headers={"X-Ayla-Bridge-Key": bridge_key},
        )
        assert st0.status_code == 200
        assert st0.json()["connected"] is False

        # 3. Super Admin faz heartbeat
        p1 = await client.get(
            "/api/auth/desktop-bridge/poll?tab=companies&theme=light",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert p1.status_code == 200
        assert p1.json()["commands"] == []

        st1 = await client.get(
            "/api/auth/desktop-bridge/status",
            headers={"X-Ayla-Bridge-Key": bridge_key},
        )
        assert st1.status_code == 200
        assert st1.json()["connected"] is True
        assert st1.json()["theme"] == "light"
        assert st1.json()["active_tab"] == "companies"

        # 4. Ayla Desktop envia comando de Modo Escuro + aba Leads ao vivo
        cmd_res = await client.post(
            "/api/auth/desktop-bridge/command",
            headers={"X-Ayla-Bridge-Key": bridge_key},
            json={"admin_theme": "dark", "open_tab": "leads"},
        )
        assert cmd_res.status_code == 200
        assert cmd_res.json()["connected"] is True

        # 5. Super Admin recebe o comando no próximo poll e limpa a fila
        p2 = await client.get(
            "/api/auth/desktop-bridge/poll?tab=companies&theme=light",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert p2.status_code == 200
        cmds = p2.json()["commands"]
        assert len(cmds) == 1
        assert cmds[0]["admin_theme"] == "dark"
        assert cmds[0]["open_tab"] == "leads"

        p3 = await client.get(
            "/api/auth/desktop-bridge/poll?tab=leads&theme=dark",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert p3.status_code == 200
        assert p3.json()["commands"] == []

        # 6. Radar Proativo (Modo Sentinela): bloqueia chave errada e detecta lead novo
        bad_radar = await client.get(
            "/api/auth/desktop-bridge/radar",
            headers={"X-Ayla-Bridge-Key": "errada"},
        )
        assert bad_radar.status_code == 403

        lead_create = await client.post(
            "/api/leads",
            json={
                "name": "Carlos Sentinela",
                "business_name": "Pizzaria Radar",
                "whatsapp": "65999887766",
                "city": "Pontes e Lacerda",
                "segment": "Delivery / Alimentação",
            },
        )
        assert lead_create.status_code == 201

        radar_ok = await client.get(
            "/api/auth/desktop-bridge/radar",
            headers={"X-Ayla-Bridge-Key": bridge_key},
        )
        assert radar_ok.status_code == 200
        rdata = radar_ok.json()
        assert rdata["ok"] is True
        assert rdata["leads_total"] >= 1
        assert rdata["latest_lead"]["business_name"] == "Pizzaria Radar"
        assert rdata["companies_total"] >= 1
        assert len(rdata["recent_leads"]) >= 1

        # 7. Briefing 2 Etapas + Provisionamento Automático de 15 Dias Grátis pela Ayla Desktop
        brief_lead = await client.post(
            "/api/leads",
            json={
                "name": "Laura Teste",
                "business_name": "Salão Sempre Bela Teste",
                "whatsapp": "65984466197",
                "city": "Pontes e Lacerda",
                "segment": "Barbearia / Salão de Beleza",
                "notes": (
                    "Cor: rose | Tema: dark | Layout: editorial\n"
                    "Fotos: Usar fotos profissionais provisórias (trocar depois)\n"
                    "Email: laura.teste@bela.com\n"
                    "Horário: Ter a Sáb 08h às 19h\n"
                    "Serviços: Corte R$ 45, Escova R$ 60"
                ),
            },
        )
        assert brief_lead.status_code == 201
        lead_id = brief_lead.json()["id"]

        prov = await client.post(
            "/api/auth/desktop-bridge/provision-trial",
            headers={"X-Ayla-Bridge-Key": bridge_key},
            json={"lead_id": lead_id},
        )
        assert prov.status_code == 200
        pdata = prov.json()
        assert pdata["ok"] is True
        assert pdata["primary_color"] == "rose"
        assert pdata["theme_mode"] == "dark"
        assert pdata["layout_style"] == "editorial"
        assert pdata["owner_email"] == "laura.teste@bela.com"
        assert pdata["trial_days"] == 15
        assert "5565984466197" in pdata["whatsapp_url"]

        # Dona recém-criada consegue fazer login real no painel dela!
        owner_login = await client.post(
            "/api/auth/login",
            data={"username": pdata["owner_email"], "password": pdata["owner_password"]},
        )
        assert owner_login.status_code == 200
        assert owner_login.json()["role"] == "owner"
        assert owner_login.json()["company_slug"] == pdata["company_slug"]

        # Atualiza status do lead pela ponte
        upd = await client.post(
            "/api/auth/desktop-bridge/update-lead",
            headers={"X-Ayla-Bridge-Key": bridge_key},
            json={"lead_id": lead_id, "status": "cliente"},
        )
        assert upd.status_code == 200
        assert upd.json()["status"] == "cliente"

        # 8. Prévia Instantânea de 15 Dias Grátis (/api/leads/start-trial) com e-mail válido + senha própria + isolamento Owner
        bad_email = await client.post(
            "/api/leads/start-trial",
            json={
                "name": "Marina",
                "business_name": "Studio Marina",
                "whatsapp": "65988776655",
                "email": "email-invalido",
                "password": "minhasenha123",
            },
        )
        assert bad_email.status_code == 400

        inst = await client.post(
            "/api/leads/start-trial",
            json={
                "name": "Marina Instantânea",
                "business_name": "Studio Marina Bela",
                "whatsapp": "65988776655",
                "city": "Pontes e Lacerda",
                "segment": "Barbearia / Salão de Beleza",
                "email": "marina.bela@gmail.com",
                "password": "Marina2026!",
            },
        )
        assert inst.status_code == 201
        idata = inst.json()
        assert idata["ok"] is True
        assert idata["role"] == "owner"
        assert idata["business_type"] == "salon"
        assert idata["owner_email"] == "marina.bela@gmail.com"
        assert idata["trial_days"] == 15
        owner_hdr = {"Authorization": f"Bearer {idata['access_token']}"}

        # Cliente consegue entrar no /admin usando o próprio e-mail e senha escolhidos!
        self_login = await client.post(
            "/api/auth/login",
            data={"username": "marina.bela@gmail.com", "password": "Marina2026!"},
        )
        assert self_login.status_code == 200
        assert self_login.json()["company_slug"] == idata["company_slug"]

        # Owner consegue personalizar a própria loja no assistente da Ayla
        upd_co = await client.put(
            f"/api/companies/{idata['company_slug']}",
            headers=owner_hdr,
            json={
                "primary_color": "purple",
                "theme_mode": "dark",
                "services": [
                    {"title": "Progressiva", "category": "Cabelo", "description": "Alisamento", "price": "R$ 150,00"}
                ],
            },
        )
        assert upd_co.status_code == 200
        assert upd_co.json()["primary_color"] == "purple"
        assert upd_co.json()["theme_mode"] == "dark"
        assert len(upd_co.json()["services"]) == 1

        # Segurança: Owner NUNCA acessa rota de Super Admin (/api/leads -> 403)
        forbidden = await client.get("/api/leads", headers=owner_hdr)
        assert forbidden.status_code == 403

        # Super Admin consegue excluir empresa com usuário dono + serviços vinculados sem erro de FK!
        del_co = await client.delete(
            f"/api/companies/{idata['company_slug']}",
            headers={"Authorization": f"Bearer {admin_token}"},
        )
        assert del_co.status_code == 204


@pytest.mark.asyncio
async def test_platform_ayla_whatsapp_channel_and_hidden_from_public(monkeypatch):
    from app.services.ai_service import ai_service

    original_client = ai_service.client
    ai_service.client = None
    try:
        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            owner_login = await client.post(
                "/api/auth/login",
                data={"username": "donoa@test.com", "password": "dono123"},
            )
            owner_token = owner_login.json()["access_token"]

            admin_login = await client.post(
                "/api/auth/login",
                data={"username": "admin@test.com", "password": "admin123"},
            )
            admin_token = admin_login.json()["access_token"]

            # 1. Owner comum NÃO pode provisionar o canal oficial da plataforma -> 403
            forb = await client.post(
                "/api/whatsapp/platform/ensure",
                headers={"Authorization": f"Bearer {owner_token}"},
            )
            assert forb.status_code == 403

            # 2. Configura Evolution API numa loja existente para validar herança automática
            await client.put(
                "/api/companies/loja-a/whatsapp/config",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={
                    "whatsapp_provider": "evolution",
                    "whatsapp_evolution_url": "http://109.111.47.84:8080",
                    "whatsapp_evolution_key": "chave-evolution-teste",
                },
            )

            # 3. Super Admin cria/garante o canal oficial da CiberCosmos IA (Ayla)
            ens = await client.post(
                "/api/whatsapp/platform/ensure",
                headers={"Authorization": f"Bearer {admin_token}"},
            )
            assert ens.status_code == 200
            edata = ens.json()
            assert edata["slug"] == "cibercosmos-ia"
            assert edata["business_type"] == "platform"

            # 4. Canal interno da plataforma NÃO aparece na vitrine pública /api/companies/
            pub = await client.get("/api/companies/")
            assert pub.status_code == 200
            slugs = [c["slug"] for c in pub.json()]
            assert "cibercosmos-ia" not in slugs

            # 5. Config do WhatsApp da Ayla já nasce ligada e herdando URL/Key da Evolution API
            cfg = await client.get(
                "/api/companies/cibercosmos-ia/whatsapp/config",
                headers={"Authorization": f"Bearer {admin_token}"},
            )
            assert cfg.status_code == 200
            cdata = cfg.json()
            assert cdata["whatsapp_enabled"] is True
            assert cdata["whatsapp_evolution_url"] == "http://109.111.47.84:8080"
            assert cdata["whatsapp_evolution_key"] == "chave-evolution-teste"

            # 6. Simulação no canal da Ayla responde como vendedora comercial (sem pedido de comida)
            sim = await client.post(
                "/api/companies/cibercosmos-ia/whatsapp/simulate",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={
                    "customer_phone": "5565988112233",
                    "customer_name": "Marcos Empresário",
                    "message": "Quanto custa a CiberCosmos IA?",
                },
            )
            assert sim.status_code == 200
            sdata = sim.json()
            assert sdata["handled"] is True
            assert sdata["created_order"] is None
            assert "ayla" in sdata["reply"].lower()
            assert "100" in sdata["reply"]

            # 7. Quando Ayla captura interesse via create_lead, salva automaticamente na aba Leads
            async def fake_ayla_lead_reply(**kwargs):
                assert kwargs.get("business_type") == "platform"
                return {
                    "reply": "Perfeito, Marcos! Já anotei os dados da Padaria Sol para liberar seus 15 dias grátis!",
                    "transcript": "",
                    "handoff_to_human": False,
                    "create_order": None,
                    "create_lead": {
                        "name": "Marcos Empresário",
                        "business_name": "Padaria Sol",
                        "city": "Pontes e Lacerda",
                        "segment": "Padaria",
                        "notes": "Quer testar o WhatsApp IA",
                    },
                }

            monkeypatch.setattr(ai_service, "generate_whatsapp_reply", fake_ayla_lead_reply)
            sim2 = await client.post(
                "/api/companies/cibercosmos-ia/whatsapp/simulate",
                headers={"Authorization": f"Bearer {admin_token}"},
                json={
                    "customer_phone": "5565988112233",
                    "customer_name": "Marcos Empresário",
                    "message": "Quero testar na minha Padaria Sol em Pontes e Lacerda!",
                },
            )
            assert sim2.status_code == 200
            assert sim2.json()["created_lead"] is not None

            leads_res = await client.get(
                "/api/leads",
                headers={"Authorization": f"Bearer {admin_token}"},
            )
            assert leads_res.status_code == 200
            assert any(
                l["business_name"] == "Padaria Sol" and "5565988112233" in l["whatsapp"]
                for l in leads_res.json()
            )
    finally:
        ai_service.client = original_client

