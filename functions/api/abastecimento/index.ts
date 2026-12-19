import { authorizeWrite } from '../../lib/auth';
import { jsonResponse } from '../../lib/http';
import type { Env, PagesFunction } from '../../types';

interface AbastecimentoInput {
  date?: unknown;
  odometer?: unknown;
  gas_L?: unknown;
  p_gas?: unknown;
  eth_L?: unknown;
  p_eth?: unknown;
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

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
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
};
