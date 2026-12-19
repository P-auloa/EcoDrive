import sqlite3
import matplotlib.pyplot as plt
import pandas as pd

# 1. Conectar ao banco de dados SQLite
db_path = "C:/Users/paulo/PROJETOS/EcoDrive/data/fuel_monitor.db"
conn = sqlite3.connect(db_path)

# 2. Extrair os dados da tabela (ajuste o nome da tabela se for diferente de 'fuel_monitor')
query = "SELECT id, date, price_gasoline FROM fuel_records"
df = pd.read_sql_query(query, conn)

# Fechar a conexão após a leitura
conn.close()

# 3. Tratar os dados
df["date"] = pd.to_datetime(df["date"])
df = df.sort_values(by="date")

# 4. Plotar o gráfico de linha
plt.figure(figsize=(10, 5))
plt.plot(
    df["date"],
    df["price_gasoline"],
    marker="o",
    linestyle="-",
    linewidth=2,
    color="#1f77b4",
    label="Preço da Gasolina",
)

# Personalização do gráfico
plt.title(
    "Evolução do Preço da Gasolina ao Longo do Tempo",
    fontsize=14,
    fontweight="bold",
)

plt.ylim(bottom=5, top=10)
plt.xlabel("Datas do abastecimento", fontsize=11)
plt.ylabel("Preço (R$)", fontsize=11)
plt.grid(True, linestyle="--", alpha=0.6)
plt.xticks(rotation=45)
plt.tight_layout()

# 5. Exibir o gráfico
plt.show()