import type { FuelRecord } from '../types';

type NullableNumber = number | null;

export interface FuelStats {
  latest: {
    efficiency: NullableNumber;
    ema_5: NullableNumber;
    ckm: NullableNumber;
    gas_ratio: NullableNumber;
    is_anomaly: boolean;
    deviation: NullableNumber;
  };
  averages: {
    efficiency: NullableNumber;
    ckm: NullableNumber;
    gas_ratio_avg: NullableNumber;
  };
  insight_metrics: {
    correlation_mix_eff: NullableNumber;
    total_distance: NullableNumber;
    total_spent: NullableNumber;
  };
}

function jsonNumber(value: number): NullableNumber {
  return Number.isFinite(value) ? value : null;
}

function mean(values: number[]): number {
  if (values.length === 0) return Number.NaN;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function sampleStandardDeviation(values: number[], average: number): number {
  if (values.length < 2) return Number.NaN;
  const squaredDifferences = values.reduce(
    (sum, value) => sum + (value - average) ** 2,
    0,
  );
  return Math.sqrt(squaredDifferences / (values.length - 1));
}

function pearsonCorrelation(x: number[], y: number[]): number {
  const pairs = x
    .map((value, index) => ({ x: value, y: y[index] }))
    .filter((pair) => !Number.isNaN(pair.x) && !Number.isNaN(pair.y));

  if (pairs.length < 2) return Number.NaN;

  const averageX = mean(pairs.map((pair) => pair.x));
  const averageY = mean(pairs.map((pair) => pair.y));
  let covariance = 0;
  let varianceX = 0;
  let varianceY = 0;

  for (const pair of pairs) {
    const deltaX = pair.x - averageX;
    const deltaY = pair.y - averageY;
    covariance += deltaX * deltaY;
    varianceX += deltaX ** 2;
    varianceY += deltaY ** 2;
  }

  return covariance / Math.sqrt(varianceX * varianceY);
}

function exponentialMovingAverage(values: number[], span: number): number[] {
  const alpha = 2 / (span + 1);
  let average = Number.NaN;
  let oldWeight = 1;

  return values.map((value) => {
    if (Number.isNaN(value)) {
      if (!Number.isNaN(average)) oldWeight *= 1 - alpha;
      return average;
    }

    if (Number.isNaN(average)) {
      average = value;
      oldWeight = 1;
      return average;
    }

    oldWeight *= 1 - alpha;
    average = (oldWeight * average + alpha * value) / (oldWeight + alpha);
    oldWeight = 1;
    return average;
  });
}

export function analyzeFuelData(records: FuelRecord[]): FuelStats | { error: string } {
  if (records.length < 2) {
    return { error: 'Dados insuficientes para análise de tendências.' };
  }

  const sortedRecords = [...records].sort(
    (a, b) => a.date.localeCompare(b.date) || a.odometer - b.odometer,
  );
  const efficiencies: number[] = [];
  const costsPerKm: number[] = [];
  const gasRatios: number[] = [];
  let previousOdometer: number | undefined;

  for (const record of sortedRecords) {
    const totalLiters = record.gasoline_liters + record.ethanol_liters;
    const distance = previousOdometer === undefined
      ? Number.NaN
      : record.odometer - previousOdometer;

    efficiencies.push(distance / totalLiters);
    costsPerKm.push(record.total_cost / distance);
    gasRatios.push((record.gasoline_liters / totalLiters) * 100);
    previousOdometer = record.odometer;
  }

  const validEfficiencies = efficiencies.filter((value) => !Number.isNaN(value));
  const averageEfficiency = mean(validEfficiencies);
  const standardDeviation = sampleStandardDeviation(validEfficiencies, averageEfficiency);
  const latestEfficiency = efficiencies[efficiencies.length - 1];
  let deviation = 0;
  let isAnomaly = false;
  if (validEfficiencies.length >= 3 && standardDeviation > 0) {
    deviation = Math.abs(latestEfficiency - averageEfficiency) / standardDeviation;
    isAnomaly = deviation > 1.5;
  }
  const correlation = pearsonCorrelation(gasRatios, efficiencies);
  const movingAverages = exponentialMovingAverage(efficiencies, 5);
  const odometers = sortedRecords.map((record) => record.odometer);
  const totalDistance = Math.max(...odometers) - Math.min(...odometers);

  return {
    latest: {
      efficiency: jsonNumber(latestEfficiency),
      ema_5: jsonNumber(movingAverages[movingAverages.length - 1]),
      ckm: jsonNumber(costsPerKm[costsPerKm.length - 1]),
      gas_ratio: jsonNumber(gasRatios[gasRatios.length - 1]),
      is_anomaly: isAnomaly,
      deviation: jsonNumber(deviation),
    },
    averages: {
      efficiency: jsonNumber(averageEfficiency),
      ckm: jsonNumber(mean(costsPerKm.filter((value) => !Number.isNaN(value)))),
      gas_ratio_avg: jsonNumber(mean(gasRatios.filter((value) => !Number.isNaN(value)))),
    },
    insight_metrics: {
      correlation_mix_eff: Number.isNaN(correlation) ? 0 : jsonNumber(correlation),
      total_distance: jsonNumber(totalDistance),
      total_spent: jsonNumber(
        sortedRecords.reduce((sum, record) => sum + record.total_cost, 0),
      ),
    },
  };
}
