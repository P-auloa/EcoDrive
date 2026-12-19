# EcoDrive Flex

Sistema de monitoramento de consumo para veiculos flex (gasolina e etanol), com frontend React, modo local Node.js/Python/SQLite e deploy de producao Cloudflare Pages/Functions/D1.

- Frontend: React + Vite
- Backend local: Node.js + Express (`server.ts`)
- Backend de producao: Cloudflare Pages Functions (`functions/api/`)
- Banco local: SQLite (`data/fuel_monitor.db`)
- Banco de producao: Cloudflare D1 (`schema.sql`)
- Analise local: Python (`processor_engine.py`)
- Analise de producao: TypeScript (`functions/lib/processor.ts`)
- IA opcional: Google Gemini no backend

## Estrutura principal

```text
EcoDrive/
├── src/                  # Frontend React
├── data/                 # Banco SQLite local
├── server.ts             # API Node.js
├── run_app.py            # Launcher recomendado (abre navegador)
├── main.py               # CLI Python opcional
├── database.py           # Acesso SQLite em Python
├── processor_engine.py   # Calculos e estatisticas
├── package.json
└── .env.local
```

## Requisitos

- Node.js 18+
- Python 3.8+

## Instalacao

```bash
npm install
pip install pandas numpy
```

Insights (sem custo por padrao):

- O app usa **insights locais** (regras com seus dados). Nao gasta API.
- Para ativar Gemini (opcional, com limites do tier gratuito):
  1. Copie `.env.example` para `.env.local`
  2. `GEMINI_ENABLED=true` e `GEMINI_API_KEY=sua_chave`
  3. No AI Studio, evite billing pago; use projeto no tier gratuito.

## Como executar

### Modo recomendado (simples)

```bash
python run_app.py
```

Esse comando:
- inicia o servidor web
- abre o navegador em `http://localhost:3000`

Para parar, use `Ctrl+C`.

### Modo manual

```bash
npm run dev
```

### CLI Python (opcional)

```bash
python main.py
```

> Evite rodar CLI e Web ao mesmo tempo para reduzir concorrencia de escrita no SQLite.

## Banco de dados

Tabela principal: `fuel_records`

Campos:
- `id`, `date`, `odometer`
- `gasoline_liters`, `ethanol_liters`
- `price_gasoline`, `price_ethanol`
- `total_cost`

Restricao:
- `UNIQUE(date, odometer)`

## API local (Node/Express)

- `GET /api/dashboard` -> retorna dashboard completo (stats + insights + records)
- `POST /api/abastecimento` -> cria registro
- `DELETE /api/abastecimento/:id` -> remove registro
- `GET /api/stats` -> redirect legado para `/api/dashboard`
- `GET /api/insights` -> redirect legado para `/api/dashboard`

Exemplo de payload (`POST /api/abastecimento`):

```json
{
  "date": "2026-04-26",
  "odometer": 10500,
  "gas_L": 20.5,
  "p_gas": 5.89,
  "eth_L": 10.0,
  "p_eth": 3.79
}
```

## Deploy em Cloudflare Pages + D1

1. Crie um banco D1 e aplique `schema.sql` (pelo console D1 ou com Wrangler):

   ```bash
   npx wrangler d1 execute NOME_DO_BANCO --remote --file=schema.sql
   ```

2. Crie/conecte o projeto Pages ao repositorio e configure:
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Functions directory: `functions/` (detectado pelo Pages).
3. Em Pages > Settings > Functions > D1 database bindings, adicione o binding
   `DB` apontando para o banco criado. Salve e faça novo deploy após configurar
   o binding.
4. Configure `GEMINI_API_KEY` como secret opcional em Pages > Settings >
   Variables and Secrets. Sem chave ou se o Gemini falhar, os insights locais
   são usados. A chave nunca deve ser configurada no frontend.
5. `ADMIN_TOKEN` também é opcional e protege POST/DELETE por
   `Authorization: Bearer <token>`. O frontend atual não tem fluxo para solicitar
   esse token; ao defini-lo, os cadastros e exclusões pela interface serão
   recusados até existir um fluxo de autenticação seguro. Não coloque esse
   segredo no bundle ou em variáveis Vite públicas.

As Pages Functions usam apenas o binding `env.DB` e variáveis de ambiente do
contexto Cloudflare. `server.ts`, `database.py`, `inputs.py` e `main.py`
continuam disponíveis para execução local; o deploy Pages não inicia o servidor
Express nem o processador Python.

## Troubleshooting rapido

- **Erro 500**: veja o terminal do Node e confirme que `data/fuel_monitor.db` existe.
- **Dados nao aparecem**: verifique se Python e Node apontam para o mesmo banco.
- **Gemini falha**: confirme `GEMINI_API_KEY` e uso de `ai.models.generateContent(...)`.
- **Frontend travado**: reinicie com `npm run dev -- --force`.

## Comandos uteis

```bash
npm run dev
npm run build
npm run clean
python run_app.py
python main.py
```

---

## 👨‍💻 Autor e Contribuição

**Desenvolvedor:** Paulo
**Localização:** Santarém
**Stack:** Python + Node.js + React + SQLite

Este projeto foi desenvolvido como aprendizado em desenvolvimento full-stack híbrido.
