# EcoDrive Flex

Sistema de monitoramento de consumo para veiculos flex (gasolina e etanol), com frontend React, modo local Node.js/Python/SQLite e deploy em Cloudflare Workers com Static Assets e D1.

- Frontend: React + Vite
- Backend local: Node.js + Express (`server.ts`)
- Backend de producao: Cloudflare Worker (`worker/index.ts`)
- Assets de producao: Cloudflare Workers Static Assets (`dist/`)
- Banco local: SQLite (`data/fuel_monitor.db`)
- Banco de producao: Cloudflare D1 (`schema.sql`)
- Analise local: Python (`processor_engine.py`)
- Analise de producao: TypeScript (`worker/processor.ts`)
- IA opcional: Google Gemini no backend

## Estrutura principal

```text
EcoDrive/
├── src/                  # Frontend React
├── worker/               # Worker, rotas API e processador TypeScript
├── data/                 # Banco SQLite local
├── server.ts             # API Node.js
├── schema.sql            # Schema para Cloudflare D1
├── wrangler.jsonc        # Configuracao do Worker, assets e binding D1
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

## Deploy em Cloudflare Workers + Static Assets + D1

1. Crie o banco D1:

   ```bash
   npx wrangler d1 create ecodrive-db
   ```

   Copie o `database_id` retornado e substitua
   `REPLACE_WITH_D1_DATABASE_ID` em `wrangler.jsonc`. O binding `DB` e o nome
   `ecodrive-db` ja estao configurados nesse arquivo.

2. Aplique o schema ao banco remoto:

   ```bash
   npx wrangler d1 execute ecodrive-db --remote --file=schema.sql
   ```

3. Gere os assets e publique Worker mais frontend:

   ```bash
   npm run build
   npx wrangler deploy
   ```

   O Wrangler usa `worker/index.ts` como entry point e publica a pasta `dist/`
   conforme `wrangler.jsonc`. Rotas `/api/*` sao atendidas pelo Worker; os
   demais caminhos sao servidos pelos Static Assets, com fallback SPA.

4. 
O deploy Worker usa os bindings `env.DB`, `env.ASSETS` e secrets do ambiente
Cloudflare. `server.ts`, `database.py`, `inputs.py` e `main.py` continuam
disponiveis para execucao local; o deploy nao inicia Express nem o processador
Python.

## Troubleshooting rapido

- **Erro 500 local**: veja o terminal do Node e confirme que `data/fuel_monitor.db` existe.
- **Dados nao aparecem localmente**: verifique se Python e Node apontam para o mesmo banco.
- **Dados nao aparecem no Worker**: confira o binding `DB`, o `database_id` em `wrangler.jsonc` e se `schema.sql` foi aplicado ao banco remoto.
- **Gemini falha**: confira o secret `GEMINI_API_KEY`; os insights locais sao usados como fallback.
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

**Desenvolvedor:** Paulo Andrade
**Localização:** Santarém
**Stack:** Python + Node.js + React + SQLite

Este projeto foi desenvolvido como aprendizado em desenvolvimento full-stack híbrido.
