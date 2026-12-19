import { analyzeFuelData } from '../lib/processor';
import { jsonResponse } from '../lib/http';
import type { Env, FuelRecord, PagesFunction } from '../types';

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

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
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
};
