# 🌐 OmniSite AI — Plataforma SaaS Multi-tenant com Atendimento por IA & Pedidos ao Vivo

> Plataforma completa **Full Stack** que permite a múltiplas empresas terem sua própria vitrine comercial personalizada, carrinho de pedidos e atendente virtual inteligente powered by **Google Gemini**, **FastAPI (Full Async)** e **React + Vite**.

🔗 **Aplicação no ar (Produção):** https://omnisite-ai.onrender.com  
🔐 **Painel Administrativo:** https://omnisite-ai.onrender.com/admin  
📖 **Documentação Swagger da API:** https://omnisite-ai.onrender.com/docs

---

## ✨ Principais Funcionalidades

### 🏪 Vitrine Comercial Multi-tenant (`/loja/:slug`)
- **Identidade visual por empresa:** cor principal, tipografia (`sans`, `serif`, `mono`), logotipo, banner de capa, vídeo de apresentação (MP4 ou YouTube) e título da seção personalizável (*Cardápio*, *Produtos & Preços*, *Serviços*).
- **Carrinho & Checkout Inteligente:** cálculo automático de totais, escolha de entrega/retirada e pagamento, com envio configurável por empresa (**Painel ao Vivo**, **WhatsApp** ou **ambos**).
- **Disponibilidade em tempo real:** itens pausados no painel exibem etiqueta *Esgotado* e bloqueiam adição ao carrinho.

### 🤖 Atendente Virtual com Google Gemini
- **Contexto dinâmico do banco:** lê automaticamente horários, contatos, regras do dono, catálogo de itens/preços, itens esgotados e o **carrinho atual do cliente**.
- **Memória de conversa:** recebe o histórico recente da sessão para manter o diálogo natural sem repetir saudações.

### 🛠️ Painel Administrativo & Pedidos ao Vivo (`/admin`)
- **Autenticação JWT & RBAC:** senhas criptografadas com `bcrypt` e controle de acesso por perfil (`admin` gerencia toda a plataforma e usuários; `owner` edita apenas sua própria empresa).
- **Upload permanente em nuvem:** integração assíncrona com **Cloudinary** para imagens e vídeos (com fallback local em desenvolvimento).
- **Pedidos ao Vivo:** atualização automática (polling), resumo financeiro do dia (**Pedidos Hoje**, **Faturamento**, **Em Aberto**), alerta sonoro, notificações nativas no navegador/PC e **impressão de comanda térmica (72mm/80mm)**.

---

## 🛠️ Tecnologias Utilizadas

- **Backend:** Python 3.12, FastAPI (Async), SQLAlchemy 2.0 (Async), Pydantic, PyJWT, Passlib/Bcrypt, Poetry.
- **Banco de Dados:** PostgreSQL (`asyncpg`) em produção e SQLite (`aiosqlite`) em desenvolvimento local.
- **Inteligência Artificial:** Google GenAI SDK (`gemini-3.5-flash-lite` com fallback de modelos).
- **Mídia:** Cloudinary SDK.
- **Frontend:** React, Vite, React Router, Tailwind CSS v4, Lucide Icons.
- **Infraestrutura:** Docker (multi-stage build unificando Node + Python) e deploy contínuo no Render.

---

## 🏗️ Arquitetura

```text
[ Visitante (/loja/:slug) ]       [ Admin / Dono (/admin) ]
            │                                 │
            └────────────────┬────────────────┘
                             │ (HTTP / JSON + JWT)
                             ▼
             [ FastAPI Backend (Full Async) ]
              ├─ Serve API (/api/*) & SPA React (dist/)
              ├─ Autenticação JWT + RBAC (admin / owner)
              ├─ PostgreSQL / SQLite (SQLAlchemy Async)
              ├─ Google Gemini (Atendimento com contexto)
              └─ Cloudinary (Armazenamento de mídias)
```

---

## 📦 Como Executar Localmente

### Pré-requisitos
- Python 3.12+ e Poetry (`pip install poetry`)
- Node.js 22+

### 1. Clonar e configurar variáveis de ambiente
```bash
git clone https://github.com/ferreiragomesrosemberg-code/omnisite-ai.git
cd omnisite-ai
copy .env.example .env
```
Preencha o `.env` com sua `GEMINI_API_KEY` (opcional: sem ela a IA funciona em modo demonstração).

### 2. Instalar dependências e compilar o Frontend
```bash
poetry install
cd frontend-react
npm install
npm run build
cd ..
```

### 3. Iniciar o servidor unificado
```bash
poetry run uvicorn app.main:app --reload
```
Acesse `http://127.0.0.1:8000` (Vitrine), `http://127.0.0.1:8000/admin` (Painel) e `http://127.0.0.1:8000/docs` (Swagger).

---

## 🐳 Executar com Docker
```bash
docker compose up --build
```

---

## 👨‍💻 Autor

Desenvolvido por **Rosemberg Ferreira Gomes**  
GitHub: [@ferreiragomesrosemberg-code](https://github.com/ferreiragomesrosemberg-code)

---

## 🔒 Licença

**Software Proprietário — Todos os direitos reservados.**  
Copyright © 2026 Rosemberg Ferreira Gomes. Consulte o arquivo [LICENSE](./LICENSE).  
O código-fonte não pode ser copiado, redistribuído ou utilizado comercialmente sem autorização expressa do autor.
