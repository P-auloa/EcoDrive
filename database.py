import os
import sqlite3
from typing import List, Dict, Any
from datetime import datetime

class FuelDatabase:
    def __init__(self, db_path: str = None):
        """
        Inicializa a gestão da base de dados. 
        Garante a sincronização de caminhos com o server.ts (pasta 'data').
        """
        if db_path is None:
            # Lógica para localizar a pasta 'data' independentemente de onde o script é chamado
            base_dir = os.path.dirname(os.path.abspath(__file__))
            # Se o arquivo estiver dentro de uma subpasta (como 'src'), sobe um nível
            if os.path.basename(base_dir) == 'src':
                base_dir = os.path.dirname(base_dir)
            self.db_path = os.path.join(base_dir, "data", "fuel_monitor.db")
        else:
            self.db_path = db_path

        # Garante que o diretório existe para evitar erros de I/O
        os.makedirs(os.path.dirname(self.db_path), exist_ok=True)
        
        # Cria a tabela inicial
        self._create_table()
        # Executa a migração para adicionar colunas Flex se necessário (Prevenção de Crash)
        self._migrate_schema()

    def _create_table(self):
        """Cria a estrutura base para veículos Flex se não existir."""
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            cursor.execute("""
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
            """)
            conn.commit()

    def _migrate_schema(self):
        """
        Verifica a estrutura da tabela e adiciona colunas ausentes.
        Essencial para usuários que já possuíam dados na versão anterior.
        """
        new_columns = [
            ("gasoline_liters", "REAL DEFAULT 0"),
            ("ethanol_liters", "REAL DEFAULT 0"),
            ("price_gasoline", "REAL DEFAULT 0"),
            ("price_ethanol", "REAL DEFAULT 0")
        ]
        with sqlite3.connect(self.db_path) as conn:
            cursor = conn.cursor()
            # Obtém informações das colunas existentes
            cursor.execute("PRAGMA table_info(fuel_records)")
            existing_columns = [col[1] for col in cursor.fetchall()]
            
            for col_name, col_type in new_columns:
                if col_name not in existing_columns:
                    try:
                        cursor.execute(f"ALTER TABLE fuel_records ADD COLUMN {col_name} {col_type}")
                        print(f"[MIGRAÇÃO] Coluna '{col_name}' adicionada ao SQLite.")
                    except Exception as e:
                        print(f"[AVISO] Falha ao migrar {col_name}: {e}")
            conn.commit()

    def add_record(self, 
                   date_str: str, 
                   odometer: float, 
                   gas_L: float, 
                   eth_L: float, 
                   p_gas: float, 
                   p_eth: float) -> bool:
        """
        Adiciona um novo registro de abastecimento Flex.
        O custo total é calculado automaticamente para garantir integridade financeira.
        """
        try:
            # Cálculo do investimento total baseado na mistura
            total_cost = (gas_L * p_gas) + (eth_L * p_eth)
            
            # Padrão para data caso não informada
            if not date_str:
                date_str = datetime.now().strftime("%Y-%m-%d")

            with sqlite3.connect(self.db_path) as conn:
                cursor = conn.cursor()
                cursor.execute("""
                    INSERT INTO fuel_records 
                    (date, odometer, gasoline_liters, ethanol_liters, price_gasoline, price_ethanol, total_cost) 
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                """, (date_str, odometer, gas_L, eth_L, p_gas, p_eth, total_cost))
                conn.commit()
            return True
        except sqlite3.IntegrityError:
            # Impede duplicatas (mesma data e km)
            return False
        except Exception as e:
            print(f"[ERRO DB] Falha ao inserir: {e}")
            return False

    def fetch_all(self) -> List[Dict[str, Any]]:
        """
        Recupera todo o histórico de abastecimentos.
        Ordenado cronologicamente para o motor de processamento (Pandas).
        """
        with sqlite3.connect(self.db_path) as conn:
            conn.row_factory = sqlite3.Row
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM fuel_records ORDER BY date ASC, odometer ASC")
            return [dict(row) for row in cursor.fetchall()]