import { analyzeFuelData } from './processor';
import type { Env, FuelRecord } from './types';

interface AbastecimentoInput {
  date?: unknown;
  odometer?: unknown;
  gas_L?: unknown;
  p_gas?: unknown;
  eth_L?: unknown;
  p_eth?: unknown;
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}

function authorizeWrite(request: Request, env: Env): Response | null {
  if (env.ADMIN_TOKEN === undefined) {
    return null;
  }

  if (request.headers.get('Authorization') !== `Bearer ${env.ADMIN_TOKEN}`) {
    return jsonResponse({ error: 'Não autorizado.' }, 401);
  }

  return null;
}

function buildLocalInsight(latest: Record<string, unknown>): string {
  const eff = Number(latest.efficiency) || 0;
  const gasRatio = Number(latest.gas_ratio) || 0;
  const ckm = Number(latest.ckm) || 0;

  if (gasRatio > 70) {
    return `Mix com ${gasRatio.toFixed(0)}% gasolina. Vale testar mais etanol quando o custo por km compensar. Hoje: ${eff.toFixed(1)} km/L e R$ ${ckm.toFixed(2)}/km.`;
  }
  if (gasRatio > 0 && gasRatio < 30) {
    return `Mix com ${gasRatio.toFixed(0)}% gasolina. Um pouco mais de gasolina pode melhorar rendimento em alguns motores flex. Custo atual: R$ ${ckm.toFixed(2)}/km.`;
  }
  return `Eficiência ${eff.toFixed(1)} km/L e custo R$ ${ckm.toFixed(2)}/km. Compare abastecimentos para equilibrar gasolina e etanol.`;
}

async function buildGeminiInsight(
  apiKey: string,
  latest: Record<string, unknown>,
): Promise<string> {
  const eff = Number(latest.efficiency) || 0;
  const gasRatio = Number(latest.gas_ratio) || 0;
  const ckm = Number(latest.ckm) || 0;
  const prompt = `Analise como engenheiro mecânico especialista em motores Flex:
Eficiência: ${eff.toFixed(2)} km/L.
Proporção de gasolina: ${gasRatio.toFixed(1)}%.
Custo por km: R$ ${ckm.toFixed(2)}.
Gere um conselho técnico curto (máximo duas frases) para otimizar consumo.
Marca/Modelo do veículo Toyota Etios 1.5 aut 2018`;

  const response = await fetch(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-lite:generateContent',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] }),
    },
  );

  if (!response.ok) {
    throw new Error(`Gemini respondeu HTTP ${response.status}`);
  }

  const result = await response.json() as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = result.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini retornou uma resposta vazia.');
  }

  return text;
}

async function getDashboard(env: Env): Promise<Response> {
  try {
    const result = await env.DB
      .prepare('SELECT * FROM fuel_records ORDER BY date, odometer')
      .bind()
      .all<FuelRecord>();
    const records = result.results;
    const timestamp = new Date().toISOString();

    if (records.length === 0) {
      return jsonResponse({
        available: false,
        stats: null,
        insights: null,
        records: [],
        timestamp,
      });
    }

    const stats = analyzeFuelData(records);
    const latest: Record<string, unknown> = 'latest' in stats ? stats.latest : {};
    let insights = buildLocalInsight(latest);
    let insightsSource: 'local' | 'gemini' = 'local';

    if (env.GEMINI_API_KEY) {
      try {
        insights = await buildGeminiInsight(env.GEMINI_API_KEY, latest);
        insightsSource = 'gemini';
      } catch (error) {
        console.warn(
          '[Gemini] Insights não disponíveis; usando modo local:',
          error instanceof Error ? error.message : String(error),
        );
      }
    }

    return jsonResponse({
      available: true,
      stats,
      insights,
      insightsSource,
      records,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[api/dashboard] Falha ao consultar D1:', error);
    return jsonResponse({ available: false, error: 'Falha ao carregar o dashboard.' }, 500);
  }
}

function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function nonNegativeNumber(value: unknown, defaultValue = 0): number | null {
  if (value === undefined) return defaultValue;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return null;
  }
  return value;
}

async function createAbastecimento(request: Request, env: Env): Promise<Response> {
  const unauthorized = authorizeWrite(request, env);
  if (unauthorized) return unauthorized;

  let input: AbastecimentoInput;
  try {
    const body: unknown = await request.json();
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return jsonResponse({ error: 'O corpo da requisição deve ser um objeto JSON.' }, 400);
    }
    input = body as AbastecimentoInput;
  } catch {
    return jsonResponse({ error: 'Corpo JSON inválido.' }, 400);
  }

  const date = input.date === undefined ? new Date().toISOString().slice(0, 10) : input.date;
  if (!isValidDate(date)) {
    return jsonResponse({ error: 'A data deve estar no formato AAAA-MM-DD.' }, 400);
  }

  const odometer = nonNegativeNumber(input.odometer, Number.NaN);
  const gasLiters = nonNegativeNumber(input.gas_L);
  const gasPrice = nonNegativeNumber(input.p_gas);
  const ethanolLiters = nonNegativeNumber(input.eth_L);
  const ethanolPrice = nonNegativeNumber(input.p_eth);
  if (
    odometer === null || !Number.isFinite(odometer) ||
    gasLiters === null || gasPrice === null ||
    ethanolLiters === null || ethanolPrice === null
  ) {
    return jsonResponse({
      error: 'Odômetro, litros e preços devem ser números finitos e não negativos.',
    }, 400);
  }

  const totalCost = gasLiters * gasPrice + ethanolLiters * ethanolPrice;
  if (!Number.isFinite(totalCost)) {
    return jsonResponse({ error: 'O custo total calculado está fora do limite permitido.' }, 400);
  }

  try {
    const result = await env.DB
      .prepare(`
        INSERT INTO fuel_records (
          date, odometer, gasoline_liters, ethanol_liters,
          price_gasoline, price_ethanol, total_cost
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
      `)
      .bind(date, odometer, gasLiters, ethanolLiters, gasPrice, ethanolPrice, totalCost)
      .run();

    return jsonResponse({ id: result.meta.last_row_id, success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/unique/i.test(message)) {
      return jsonResponse({
        error: 'Já existe um abastecimento com essa data e quilometragem.',
      }, 409);
    }

    console.error('[api/abastecimento] Falha ao inserir no D1:', error);
    return jsonResponse({ error: 'Falha ao registrar dados no banco de dados.' }, 500);
  }
}

async function deleteAbastecimento(
  request: Request,
  env: Env,
  rawId: string | undefined,
): Promise<Response> {
  const unauthorized = authorizeWrite(request, env);
  if (unauthorized) return unauthorized;

  if (rawId === undefined || !/^[1-9]\d*$/.test(rawId)) {
    return jsonResponse({ success: false, message: 'ID inválido.' }, 400);
  }

  const id = Number(rawId);
  if (!Number.isSafeInteger(id)) {
    return jsonResponse({ success: false, message: 'ID inválido.' }, 400);
  }

  try {
    const result = await env.DB
      .prepare('DELETE FROM fuel_records WHERE id = ?')
      .bind(id)
      .run();

    if (result.meta.changes === 0) {
      return jsonResponse({ success: false, message: 'Registro não encontrado.' }, 404);
    }

    return jsonResponse({ success: true, message: 'Registro excluído com sucesso.' });
  } catch (error) {
    console.error('[api/abastecimento/:id] Falha ao excluir no D1:', error);
    return jsonResponse({ error: 'Falha ao excluir dados.' }, 500);
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api/dashboard' && request.method === 'GET') {
      return getDashboard(env);
    }

    if (url.pathname === '/api/abastecimento' && request.method === 'POST') {
      return createAbastecimento(request, env);
    }

    const deleteMatch = url.pathname.match(/^\/api\/abastecimento\/([^/]+)$/);
    if (deleteMatch && request.method === 'DELETE') {
      return deleteAbastecimento(request, env, deleteMatch[1]);
    }

    if (url.pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Rota da API não encontrada.' }, 404);
    }

    return env.ASSETS.fetch(request);
  },
};
