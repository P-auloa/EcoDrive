import express from 'express';
import { createServer as createViteServer } from 'vite';
import * as path from 'node:path';
import cors from 'cors';
import Database from 'better-sqlite3';
import { spawn } from 'node:child_process';
import { GoogleGenAI } from '@google/genai';
import * as dotenv from 'dotenv';
import * as fs from 'node:fs';

// Carrega as configurações do arquivo .env.local
dotenv.config({ path: '.env.local' });

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const DEBUG_ENDPOINT = 'http://127.0.0.1:7263/ingest/a1322472-e6cb-4f83-8e38-65b857a79635';

async function debugLog(runId: string, hypothesisId: string, location: string, message: string, data: Record<string, unknown>) {
  // #region agent log
  fetch(DEBUG_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Debug-Session-Id': '56a098',
    },
    body: JSON.stringify({
      sessionId: '56a098',
      runId,
      hypothesisId,
      location,
      message,
      data,
      timestamp: Date.now(),
    }),
  }).catch(() => {});
  // #endregion
}

// --- CONFIGURAÇÃO DA BASE DE DADOS UNIFICADA ---
const DB_DIR = path.join(process.cwd(), 'data');
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const DB_PATH = path.join(DB_DIR, 'fuel_monitor.db');
const db = new Database(DB_PATH);

// Inicialização do Gemini
const genAI = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' });

// Setup da Tabela Flex (Sincronizada com o database.py)
db.exec(`
  CREATE TABLE IF NOT EXISTS fuel_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date TEXT NOT NULL,
    odometer REAL NOT NULL,
    gasoline_liters REAL DEFAULT 0,
    ethanol_liters REAL DEFAULT 0,
    price_gasoline REAL DEFAULT 0,
    price_ethanol REAL DEFAULT 0,
    total_cost REAL NOT NULL,
    UNIQUE(date, odometer)
  )
`);

app.use(cors());
app.use(express.json());

// --- ROTAS DA API ---

/**
 * Rota para adicionar abastecimento Flex
 * Espera campos: date, odometer, gas_L, eth_L, p_gas, p_eth
 */
app.post('/api/abastecimento', (req, res) => {
  const { date, odometer, gas_L, eth_L, p_gas, p_eth } = req.body;
  
  try {
    // Cálculo financeiro centralizado no servidor
    const totalCost = (Number(gas_L || 0) * Number(p_gas || 0)) + 
                      (Number(eth_L || 0) * Number(p_eth || 0));

    // Validação de segurança: Não permitir quilometragem regressiva na mesma data
    const stmt = db.prepare(`
      INSERT INTO fuel_records (
        date, odometer, gasoline_liters, ethanol_liters, 
        price_gasoline, price_ethanol, total_cost
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    
    const info = stmt.run(
      date || new Date().toISOString().split('T')[0], 
      odometer, 
      gas_L || 0, 
      eth_L || 0, 
      p_gas || 0, 
      p_eth || 0, 
      totalCost
    );

    res.json({ id: info.lastInsertRowid, success: true });
  } catch (error) {
    console.error('Erro ao processar abastecimento Flex:', error);
    res.status(500).json({ error: 'Falha ao registrar dados no banco de dados local.' });
  }
});
/**
 * Rota para EXCLUIR um abastecimento
 * Recebe o ID do registro a ser removido
 */
app.delete('/api/abastecimento/:id', (req, res) => {
  const { id } = req.params;

  try {
    const stmt = db.prepare('DELETE FROM fuel_records WHERE id = ?');
    const info = stmt.run(id);

    if (info.changes > 0) {
      res.json({ success: true, message: 'Registro excluído com sucesso.' });
    } else {
      res.status(404).json({ success: false, message: 'Registro não encontrado.' });
    }
  } catch (error) {
    console.error('Erro ao excluir abastecimento:', error);
    res.status(500).json({ error: 'Falha ao excluir dados.' });
  }
});
/**
 * NOVA ROTA UNIFICADA: combina stats + insights num único call
 */
app.get('/api/dashboard', async (req, res) => {
  try {
    const records = db.prepare('SELECT * FROM fuel_records ORDER BY date ASC, odometer ASC').all();

    if (!records || records.length === 0) {
      return res.json({
        available: false,
        stats: null,
        insights: null,
        records: [],
        message: 'Nenhum registro encontrado'
      });
    }

    // ===== PARTE 1: Executar processor_engine.py =====
    const processedStats = await new Promise<any>((resolve, reject) => {
      const pythonProcess = spawn('python', ['processor_engine.py']);
      let outputData = '';
      let errorData = '';

      // Envia dados pro processor
      pythonProcess.stdin.write(JSON.stringify(records));
      pythonProcess.stdin.end();

      // Captura saída
      pythonProcess.stdout.on('data', (data) => {
        outputData += data.toString();
      });

      pythonProcess.stderr.on('data', (data) => {
        errorData += data.toString();
      });

      pythonProcess.on('close', (code) => {
        if (code !== 0) {
          console.error(`[processor_engine] Exit code ${code}: ${errorData}`);
          return reject(new Error('Processor retornou erro'));
        }

        const parsed = safeJsonParse(outputData, null);
        if (!parsed) {
          return reject(new Error('Resposta do processor não é JSON válido'));
        }

        resolve(parsed);
      });
    });

    // ===== PARTE 2: Insights (local por padrão; Gemini opcional) =====
    const latest = processedStats?.latest ?? {};
    const geminiEnabled = process.env.GEMINI_ENABLED === 'true';
    const apiKey = process.env.GEMINI_API_KEY;
    let insights: string | null = buildLocalInsight(latest);
    let insightsSource: 'local' | 'gemini' = 'local';

    if (!geminiEnabled) {
      // #region agent log
      void debugLog('initial', 'H5', 'server.ts:/api/dashboard(insights)', 'Local-only mode (no API cost)', {
        geminiEnabled: false,
      });
      // #endregion
    } else if (!apiKey) {
      // #region agent log
      void debugLog('initial', 'H3', 'server.ts:/api/dashboard(gemini)', 'API key missing', { hasApiKey: false });
      // #endregion
      insights = `Modo local (sem custo): ${insights}`;
    } else {
      try {
        const eff = Number(latest.efficiency) || 0;
        const gasRatio = Number(latest.gas_ratio) || 0;
        const ckm = Number(latest.ckm) || 0;

        const prompt = `Analise como engenheiro mecânico especialista em motores Flex:
Eficiência: ${eff.toFixed(2)} km/L.
Proporção de gasolina: ${gasRatio.toFixed(1)}%.
Custo por km: R$ ${ckm.toFixed(2)}.
Gere um conselho técnico curto (máximo duas frases) para otimizar consumo.
Marca/Modelo do veículo Toyota Etios 1.5 aut 2018`;

        // Modelos com cota gratuita no AI Studio (menor custo/latência que os "pro")
        const models = ['gemini-2.0-flash-lite', 'gemini-2.5-flash-lite', 'gemini-2.0-flash'];
        let lastError: unknown = null;

        for (const model of models) {
          try {
            // #region agent log
            void debugLog('initial', 'H4', 'server.ts:/api/dashboard(gemini)', 'Calling generateContent', { model });
            // #endregion
            const result = await genAI.models.generateContent({ model, contents: prompt });
            insights = result.text ?? null;
            if (insights) {
              insightsSource = 'gemini';
              // #region agent log
              void debugLog('initial', 'H4', 'server.ts:/api/dashboard(gemini)', 'generateContent success', {
                model,
                textLength: insights.length,
              });
              // #endregion
              break;
            }
          } catch (err) {
            lastError = err;
            // #region agent log
            void debugLog('initial', 'H4', 'server.ts:/api/dashboard(gemini)', 'generateContent failed', {
              model,
              errorMessage: err instanceof Error ? err.message : String(err),
            });
            // #endregion
          }
        }

        if (!insights) {
          throw lastError ?? new Error('Resposta vazia do Gemini');
        }
      } catch (geminiErr) {
        const msg = geminiErr instanceof Error ? geminiErr.message : String(geminiErr);
        console.warn('[Gemini] Insights não disponíveis:', msg);
        // #region agent log
        void debugLog('initial', 'H4', 'server.ts:/api/dashboard(gemini)', 'All models failed', { errorMessage: msg });
        // #endregion
        const hint = geminiErrorHint(msg);
        const localInsight = buildLocalInsight(latest);
        insights = hint
          ? `${hint}\n\nModo local (sem custo): ${localInsight}`
          : `Modo local (sem custo): ${localInsight}`;
      }
    }

    // ===== RESPOSTA UNIFICADA =====
    res.json({
      available: true,
      stats: processedStats,
      insights,
      insightsSource,
      records,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[/api/dashboard] Erro:', error);
    res.status(500).json({
      available: false,
      error: (error as Error).message,
    });
  }
});

// MANTER AS ROTAS ANTIGAS PARA COMPATIBILIDADE (deprecated)
app.get('/api/stats', async (req, res) => {
  // #region agent log
  void debugLog('initial', 'H2', 'server.ts:/api/stats(redirect)', 'Deprecated stats redirect route hit', { redirect: true });
  // #endregion
  res.redirect(307, '/api/dashboard');
});

app.get('/api/insights', async (req, res) => {
  // #region agent log
  void debugLog('initial', 'H2', 'server.ts:/api/insights(redirect)', 'Deprecated insights redirect route hit', { redirect: true });
  // #endregion
  res.redirect(307, '/api/dashboard');
});

// --- INTEGRAÇÃO VITE ---
async function startServer() {
  const vite = await createViteServer({
    server: { middlewareMode: true },
    appType: 'spa',
  });
  
  app.use(vite.middlewares);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`\x1b[32m[EcoDrive Flex]\x1b[0m Servidor unificado em http://localhost:${PORT}`);
  });
}

startServer();

// Helper para validar JSON com fallback
function safeJsonParse(data: string, fallback: any = null): any {
  try {
    return JSON.parse(data);
  } catch (e) {
    console.error(`[JSON Parse] Falha: ${data.substring(0, 100)}`);
    return fallback;
  }
}

function buildLocalInsight(latest: Record<string, unknown>): string {
  const eff = Number(latest?.efficiency) || 0;
  const gasRatio = Number(latest?.gas_ratio) || 0;
  const ckm = Number(latest?.ckm) || 0;

  if (gasRatio > 70) {
    return `Mix com ${gasRatio.toFixed(0)}% gasolina. Vale testar mais etanol quando o custo por km compensar. Hoje: ${eff.toFixed(1)} km/L e R$ ${ckm.toFixed(2)}/km.`;
  }
  if (gasRatio > 0 && gasRatio < 30) {
    return `Mix com ${gasRatio.toFixed(0)}% gasolina. Um pouco mais de gasolina pode melhorar rendimento em alguns motores flex. Custo atual: R$ ${ckm.toFixed(2)}/km.`;
  }
  return `Eficiência ${eff.toFixed(1)} km/L e custo R$ ${ckm.toFixed(2)}/km. Compare abastecimentos para equilibrar gasolina e etanol.`;
}

function geminiErrorHint(message: string): string | null {
  if (message.includes('429') || message.includes('RESOURCE_EXHAUSTED') || message.includes('spending cap')) {
    return 'Limite mensal do Google AI Studio atingido. Ajuste em https://ai.studio/spend ou aguarde a renovação do ciclo.';
  }
  if (message.includes('401') || message.includes('403') || message.includes('API_KEY_INVALID')) {
    return 'Chave Gemini inválida ou sem permissão. Gere uma nova chave no Google AI Studio.';
  }
  return null;
}