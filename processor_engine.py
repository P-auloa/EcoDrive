import pandas as pd
import numpy as np
import sys
import json
from typing import List, Dict, Any

def analyze_fuel_data(records: List[Dict[str, Any]]) -> str:
    """
    Processa dados brutos de abastecimento Flex e extrai métricas de engenharia.
    Calcula a eficiência baseada no volume total (Gasolina + Etanol).
    """
    if not records or len(records) < 2:
        return json.dumps({"error": "Dados insuficientes para análise de tendências."})

    try:
        # 1. Preparação e Ordenação
        df = pd.DataFrame(records)
        df['date'] = pd.to_datetime(df['date'])
        # Ordenação por data e odômetro garante a integridade do cálculo de Delta D
        df = df.sort_values(['date', 'odometer']).reset_index(drop=True)

        # 2. Consolidação de Volumes e Custos
        # Soma os litros de ambos os combustíveis para a eficiência global
        df['total_liters'] = df['gasoline_liters'] + df['ethanol_liters']
        
        # 3. Cálculos de Performance
        # Delta D: Distância percorrida desde o último abastecimento
        df['dist_delta'] = df['odometer'].diff()
        
        # Eficiência (km/L): Delta D / Total de Litros abastecidos agora
        # Nota: Assume-se tanque cheio para que os litros atuais reflitam o consumo do trecho anterior
        df['efficiency'] = df['dist_delta'] / df['total_liters']
        
        # Custo por Quilômetro (CKM)
        df['ckm'] = df['total_cost'] / df['dist_delta']
        
        # Proporção de Gasolina na Mistura (%)
        # Importante para justificar variações na eficiência (Etanol rende menos)
        df['gas_ratio'] = (df['gasoline_liters'] / df['total_liters']) * 100
        
        # 4. Análise de Tendência (EMA - Média Móvel Exponencial)
        # Suaviza ruídos de tráfego pesado ou ar-condicionado, focando na tendência real
        df['ema_5'] = df['efficiency'].ewm(span=5, adjust=False).mean()

        # 5. Diagnóstico de Anomalias (Fronteira Estatística)
        valid_eff = df['efficiency'].dropna()
        mean_eff = valid_eff.mean()
        std_eff = valid_eff.std()
        
        latest = df.iloc[-1]
        latest_eff = latest['efficiency']
        
        is_anomaly = False
        deviation_score = 0.0
        
        # Alerta se o consumo desviar mais de 1.5 desvios padrão da média
        if len(valid_eff) >= 3 and std_eff > 0:
            deviation_score = abs(latest_eff - mean_eff) / std_eff
            is_anomaly = deviation_score > 1.5

        # 6. Correlação Financeira (O combustível mais barato resultou em melhor CKM?)
        # Comparamos a eficiência com a proporção de gasolina
        correlation_mix = df['gas_ratio'].corr(df['efficiency'])

        # 7. Estruturação do Output JSON
        result = {
            "latest": {
                "efficiency": float(latest_eff),
                "ema_5": float(df['ema_5'].iloc[-1]),
                "ckm": float(latest['ckm']),
                "gas_ratio": float(latest['gas_ratio']),
                "is_anomaly": bool(is_anomaly),
                "deviation": float(deviation_score)
            },
            "averages": {
                "efficiency": float(mean_eff),
                "ckm": float(df['ckm'].mean()),
                "gas_ratio_avg": float(df['gas_ratio'].mean())
            },
            "insight_metrics": {
                "correlation_mix_eff": float(correlation_mix) if not np.isnan(correlation_mix) else 0.0,
                "total_distance": float(df['odometer'].max() - df['odometer'].min()),
                "total_spent": float(df['total_cost'].sum())
            }
        }

        return json.dumps(result)

    except Exception as e:
        return json.dumps({"error": f"Falha no Motor Analítico: {str(e)}"})

if __name__ == "__main__":
    try:
        # Interface de entrada via Standard Input (comunicação com Node.js)
        input_data = sys.stdin.read()
        if input_data.strip():
            records = json.loads(input_data)
            print(analyze_fuel_data(records))
    except Exception as e:
        print(json.dumps({"error": f"Erro de comunicação: {str(e)}"}))