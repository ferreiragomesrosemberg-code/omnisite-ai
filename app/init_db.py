import asyncio
from sqlalchemy import select
from app.database import engine, Base, AsyncSessionLocal
from app.models import Company, Service

async def init_db():
    # 1. Cria as tabelas companies e services no banco se não existirem
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    # 2. Abre uma sessão assíncrona para inserir dados iniciais de teste
    async with AsyncSessionLocal() as session:
        # Consulta assíncrona moderna do SQLAlchemy 2.0 (select + execute)
        result = await session.execute(select(Company))
        existing_companies = result.scalars().all()

        # Só cadastra se o banco ainda estiver vazio
        if not existing_companies:
            print("Populando o banco de dados com empresas de teste...")

            # Empresa 1: Barbearia
            barbearia = Company(
                slug="barbearia-vip",
                name="Barbearia Estilo & Navalha",
                tagline="Cortes clássicos e modernos com atendimento de primeira.",
                primary_color="amber",
                email="contato@estilonavalha.com",
                phone="(11) 97777-1111",
                address="Rua Augusta, 500 - São Paulo, SP",
                hours="Terça a Sábado, das 10h às 20h",
                ai_prompt_context="""
Você é o atendente virtual da Barbearia Estilo & Navalha.
- Horário: Terça a Sábado das 10h às 20h (fechamos aos domingos e segundas).
- Atendimento preferencialmente com horário marcado pelo WhatsApp (11) 97777-1111.
- Oferecemos café expresso e cerveja artesanal aos clientes em atendimento.
- Responda de forma descontraída, moderna e amigável.
"""
            )
            barbearia.services = [
                Service(title="Corte Masculino & Fade", description="Corte na tesoura e máquina com degradê perfeito."),
                Service(title="Barba Terapia Completa", description="Toalha quente, alinhamento com navalha e hidratação com óleos premium."),
                Service(title="Combo Corte + Barba", description="O cuidado completo para seu visual com direito a chopp gelado.")
            ]

            # Empresa 2: Clínica Odontológica
            clinica = Company(
                slug="clinica-sorriso",
                name="Clínica Sorriso & Saúde",
                tagline="Tecnologia e cuidado humanizado para o seu sorriso.",
                primary_color="emerald",
                email="atendimento@sorrisosaude.com",
                phone="(11) 98888-2222",
                address="Av. Ibirapuera, 1200 - São Paulo, SP",
                hours="Segunda a Sexta, das 08h às 19h",
                ai_prompt_context="""
Você é a atendente virtual da Clínica Sorriso & Saúde.
- Horário: Segunda a Sexta das 08h às 19h.
- Planos aceitos: Unimed Dental e Amil Dental. Também fazemos particular com parcelamento.
- Casos de dor aguda recebem atendimento de emergência prioritário no mesmo dia.
- Responda sempre com muito acolhimento, empatia e profissionalismo.
"""
            )
            clinica.services = [
                Service(title="Implantes e Próteses", description="Recupere a mastigação e estética dental com tecnologia sem dor."),
                Service(title="Ortodontia & Alinhadores", description="Alinhadores transparentes rápidos e quase invisíveis."),
                Service(title="Clareamento a Laser", description="Dentes mais brancos com segurança em poucas sessões.")
            ]

            session.add_all([barbearia, clinica])
            await session.commit()
            print("✅ Banco inicializado com sucesso!")
        else:
            print("Banco de dados já contém registros.")

if __name__ == "__main__":
    asyncio.run(init_db())