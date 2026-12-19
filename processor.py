import pandas as pd
import numpy as np
from typing import Dict, Any, List

class FuelProcessor:
    def __init__(self, data: List[Dict[str, Any]]):
        self.df = pd.DataFrame(data)
        if not self.df.empty:
            self.df['date'] = pd.to_datetime(self.df['date'])
            self._calculate_metrics()

    def _calculate_metrics(self) -> None:
        """Camada analítica: Cálculos de engenharia de dados."""
        # Deltas
        self.df['dist_delta'] = self.df['odometer'].diff()
        self.df['days_delta'] = self.df['date'].diff().dt.days
        
        # Eficiência (km/L) - Usamos o 'liters' do registro atual para a distância percorrida desde o anterior
        self.df['efficiency'] = self.df['dist_delta'] / self.df['liters']
        
        # Custo por Quilômetro (CKM)
        self.df['ckm'] = self.df['total_cost'] / self.df['dist_delta']
        
        # Média Móvel Exponencial (EMA) - Últimos 5 abastecimentos
        self.df['ema_efficiency'] = self.df['efficiency'].ewm(span=5, adjust=False).mean()

    def detect_anomalies(self) -> pd.Series:
        """Detecta desvios > 1.5 desvios padrão da média histórica."""
        if len(self.df) < 3:
            return pd.Series([False] * len(self.df))
        
        mean = self.df['efficiency'].mean()
        std = self.df['efficiency'].std()
        return np.abs(self.df['efficiency'] - mean) > (1.5 * std)

    def get_correlation_report(self) -> str:
        """Correlação Preço vs Autonomia (Preço impacta CKM?)."""
        if self.df.empty or len(self.df) < 2:
            return "Dados insuficientes para correlação."
        
        correlation = self.df['price_per_liter'].corr(self.df['efficiency'])
        
        report = (
            f"--- Relatório de Correlação ---\n"
            f"Coeficiente de Correlação (Preço vs Eficiência): {correlation:.2f}\n"
            f"Interpretacao: {'Forte' if abs(correlation) > 0.7 else 'Moderada' if abs(correlation) > 0.3 else 'Fraca'}\n"
            f"Média CKM: R$ {self.df['ckm'].mean():.2f}/km\n"
        )
        return report

    def get_summary_stats(self) -> Dict[str, Any]:
        """Estatísticas globais para o dashboard."""
        if self.df.empty:
            return {}
            
        latest = self.df.iloc[-1]
        anomalies = self.detect_anomalies()
        
        return {
            "avg_efficiency": self.df['efficiency'].mean(),
            "latest_efficiency": latest['efficiency'],
            "ema_5": latest['ema_efficiency'],
            "is_anomaly": anomalies.iloc[-1] if not anomalies.empty else False,
            "total_distance": self.df['odometer'].max() - self.df['odometer'].min(),
            "total_spent": self.df['total_cost'].sum()
        }
