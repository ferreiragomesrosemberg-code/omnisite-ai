# 🌐 OmniSite AI - Plataforma Multi-tenant com Atendimento Inteligente

> Plataforma completa de geração dinâmica de sites para empresas com atendente virtual integrado powered by **Google Gemini** e **FastAPI (Full Async)**.

---

## 🚀 Sobre o Projeto

O **OmniSite AI** é uma solução moderna inspirada em arquiteturas SaaS (*Software as a Service*). Com uma única instância de backend e frontend, a plataforma é capaz de servir centenas de empresas diferentes. Cada empresa possui seu próprio endereço (*slug*), serviços, contatos e um **agente de IA personalizado** que responde com base nas regras de negócio definidas pelo dono da empresa através de um painel administrativo intuitivo.

---

## 🛠️ Tecnologias Utilizadas

- **Python 3.12+**
- **FastAPI**: Framework web moderno, de alto desempenho e 100% assíncrono.
- **SQLAlchemy 2.0 (Async)**: ORM assíncrono com suporte a SQLite/PostgreSQL.
- **aiosqlite & greenlet**: Drivers assíncronos para banco de dados.
- **Google GenAI SDK**: Integração nativa com modelos Google Gemini.
- **Poetry**: Gerenciamento profissional de dependências e ambientes virtuais.
- **Tailwind CSS & FontAwesome**: Interface web moderna, elegante e responsiva.
- **Docker & Docker Compose**: Empacotamento para fácil deploy em produção.

---

## 🏗️ Arquitetura do Sistema

```text
[ Visitante do Site ]           [ Dono da Empresa ]
         │                              │
         ▼                              ▼
  [ index.html ]                 [ admin.html ]
         │                              │
         └──────────────┬───────────────┘
                        │ (HTTP / JSON)
                        ▼
            [ FastAPI Backend (Async) ]
                        │
         ┌──────────────┴──────────────┐
         ▼                             ▼
[ SQLite (SQLAlchemy) ]       [ Google Gemini AI ]
 (Empresas & Serviços)        (Atendente Virtual)
```

---

## 📦 Como Executar o Projeto

### Pré-requisitos
- Python 3.12+
- Poetry (`pip install poetry`)

### 1. Clonar o Repositório
```bash
git clone https://github.com/SEU_USUARIO/omnisite-ai.git
cd omnisite-ai
```

### 2. Instalar as Dependências com Poetry
```bash
poetry install
```

### 3. Configurar a Chave da IA (Opcional)
Copie o arquivo `.env.example` para `.env`:
```bash
copy .env.example .env
```
Adicione sua chave gratuita obtida no [Google AI Studio](https://aistudio.google.com/):
```env
GEMINI_API_KEY=sua_chave_aqui
```
*(Caso não adicione a chave, o sistema funcionará normalmente em modo demonstração).*

### 4. Iniciar o Servidor
```bash
poetry run uvicorn app.main:app --reload
```

---

## 🖥️ Acessando a Aplicação

- **Documentação Interativa da API (Swagger):** `http://127.0.0.1:8000/docs`
- **Painel Administrativo:** Abra `frontend/admin.html` no navegador para cadastrar novas empresas.
- **Vitrine do Cliente:** Abra `frontend/index.html` no navegador para ver o site e conversar com o atendente de IA.

---

## 🐳 Executando com Docker

Se preferir rodar via containers:
```bash
docker compose up --build
```

---

## 👨‍💻 Autor

Desenvolvido por **Rosemberg Ferreira Gomes**  
GitHub: [@rosembergfg](https://github.com/rosembergfg)