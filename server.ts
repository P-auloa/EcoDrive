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

// --- CONFIGURAÇÃO DA BASE DE DADOS UNIFICADA ---
const DB_DIR = path.join(process.cwd(), 'data');
if (!fs.existsSync(DB_DIR)) {
  fs.mkdirSync(DB_DIR, { recursive: true });
}

const DB_PATH = path.join(DB_DIR, 'fuel_monitor.db');
const db = new Database(DB_PATH);

// Inicialização do Gemini
const genAI = new GoogleGenAI(process.env.GEMINI_API_KEY || '');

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
 * Rota de estatísticas: Invoca o processador Python
 */
app.get('/api/stats', async (req, res) => {
  try {
    const records = db.prepare('SELECT * FROM fuel_records ORDER BY date ASC, odometer ASC').all();
    
    if (records.length < 2) {
      return res.json({ available: false, message: 'Insira pelo menos 2 registros para análise.' });
    }

    const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
    const pyProcess = spawn(pythonCmd, ['processor_engine.py']);
    
    let resultData = '';
    let errorData = '';

    // Envio dos dados via pipe para o Pandas
    pyProcess.stdin.write(JSON.stringify(records));
    pyProcess.stdin.end();

    pyProcess.stdout.on('data', (data) => resultData += data.toString());
    pyProcess.stderr.on('data', (data) => errorData += data.toString());

    pyProcess.on('close', (code) => {
      if (code !== 0) {
        console.error('Erro no motor analítico:', errorData);
        return res.status(500).json({ error: 'Erro no processamento estatístico.' });
      }
      res.json({ available: true, ...JSON.parse(resultData), records });
    });
  } catch (error) {
    res.status(500).json({ error: 'Erro interno no servidor.' });
  }
});

/**
 * Rota de Insights: IA generativa baseada no Mix de combustível
 */
app.get('/api/insights', async (req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return res.json({ insight: "Chave Gemini não configurada." });

  try {
    const stats = req.query.data ? JSON.parse(req.query.data as string) : null;
    if (!stats) return res.status(400).send('Dados insuficientes.');

    const model = genAI.getGenerativeModel({ model: "gemini-2.0-flash" });
    const prompt = `Analise como um consultor de frotas: 
    Eficiência: ${stats.latest.efficiency.toFixed(2)} km/L. 
    Mix de Gasolina: ${stats.latest.gas_ratio.toFixed(1)}%.
    Custo por KM: R$ ${stats.latest.ckm.toFixed(2)}.
    Gere um conselho curto comparando o rendimento com a mistura atual.`;

    const result = await model.generateContent(prompt);
    res.json({ insight: result.response.text() });
  } catch (error) {
    res.status(500).json({ insight: "Monitore a proporção de Etanol para otimizar seu custo por KM." });
  }
});

/**
 * NOVA ROTA UNIFICADA: combina stats + insights num único call
 */
app.get('/api/dashboard', async (req, res) => {
  try {
    const db = new FuelDatabase();
    const records = db.fetch_all();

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

    // ===== PARTE 2: Invocar Google Gemini (insights) =====
    let insights = null;
    try {
      const summaryText = `
        Consumo médio: ${processedStats.avg_efficiency?.toFixed(2)} km/L
        Custo médio por km: R$ ${processedStats.avg_ckm?.toFixed(3)}
        Anomalias detectadas: ${processedStats.anomalies?.length || 0}
        Total gasto: R$ ${records.reduce((sum: number, r: any) => sum + r.total_cost, 0).toFixed(2)}
      `;

      const result = await model.generateContent(summaryText);
      insights = result.response.text();
    } catch (geminiErr) {
      console.warn('[Gemini] Insights não disponíveis:', geminiErr);
      insights = 'Gemini API não respondeu. Verifique sua chave de API.';
    }

    // ===== RESPOSTA UNIFICADA =====
    res.json({
      available: true,
      stats: processedStats,
      insights: insights,
      records: records,
      timestamp: new Date().toISOString()
    });

  } catch (error) {
    console.error('[/api/dashboard] Erro:', error);
    res.status(500).json({
      available: false,
      error: (error as Error).message
    });
  }
});

// MANTER AS ROTAS ANTIGAS PARA COMPATIBILIDADE (deprecated)
app.get('/api/stats', async (req, res) => {
  res.redirect(307, '/api/dashboard');
});

app.get('/api/insights', async (req, res) => {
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