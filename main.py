from database import FuelDatabase
from datetime import datetime
import sys

def main():
    # Inicializa o acesso à base de dados unificada
    # Certifique-se de que a estrutura de pastas src/database.py existe
    try:
        db = FuelDatabase()
    except Exception as e:
        print(f"[ERRO CRÍTICO] Falha ao conectar ao SQLite: {e}")
        sys.exit(1)
    
    while True:
        print("\n" + "="*50)
        print("      ECODRIVE FLEX: TERMINAL DE TELEMETRIA      ")
        print("="*50)
        print(" 1. Registrar Abastecimento (Flex/Misto)")
        print(" 2. Visualizar Log de Persistência Local")
        print(" 3. Sair")
        print("-" * 50)
        
        choice = input("Selecione uma instrução: ").strip()
        
        if choice == "1":
            try:
                print("\n[ENTRADA DE DADOS]")
                
                # Suporte a Datas Retroativas (Rigor Histórico)
                date_input = input("Data do abastecimento (AAAA-MM-DD) [Enter para HOJE]: ").strip()
                if not date_input:
                    date_input = datetime.now().strftime("%Y-%m-%d")
                
                odometer = float(input("Odômetro atual (km): "))
                
                print("\n[Módulo de Combustão: GASOLINA]")
                gas_liters = float(input("Volume abastecido (L) [0 se nenhum]: ") or 0)
                gas_price = 0.0
                if gas_liters > 0:
                    gas_price = float(input("Preço unitário (R$): "))
                
                print("\n[Módulo de Combustão: ETANOL]")
                eth_liters = float(input("Volume abastecido (L) [0 se nenhum]: ") or 0)
                eth_price = 0.0
                if eth_liters > 0:
                    eth_price = float(input("Preço unitário (R$): "))
                
                if gas_liters == 0 and eth_liters == 0:
                    print("\n[AVISO] Operação cancelada: Volume zero detectado.")
                    continue

                # Gravação na base de dados (Fonte Única da Verdade)
                # O custo total é calculado automaticamente dentro do método add_record
                success = db.add_record(
                    date_str=date_input,
                    odometer=odometer,
                    gas_L=gas_liters,
                    eth_L=eth_liters,
                    p_gas=gas_price,
                    p_eth=eth_price
                )
                
                if success:
                    print(f"\n[SUCESSO] Abastecimento de {date_input} persistido com sucesso.")
                    print("A interface Web (Canvas) atualizará os gráficos no próximo refresh.")
                else:
                    print("\n[ERRO DE INTEGRIDADE] O registro foi rejeitado.")
                    print("Motivo provável: Odômetro inferior ao último registro ou data duplicada.")
                    
            except ValueError:
                print("\n[ERRO] Entrada inválida. Utilize apenas números (ex: 10.50).")
        
        elif choice == "2":
            records = db.fetch_all()
            if not records:
                print("\n[INFO] Nenhun registro encontrado no cluster SQLite.")
            else:
                print("\n" + "-"*85)
                print(f"{'DATA':<12} | {'ODO (km)':<10} | {'GAS (L)':<8} | {'ETH (L)':<8} | {'INVESTIMENTO':<12}")
                print("-" * 85)
                for r in records:
                    print(f"{r['date']:<12} | {r['odometer']:<10.1f} | {r['gasoline_liters']:<8.2f} | {r['ethanol_liters']:<8.2f} | R$ {r['total_cost']:>10.2f}")
                print("-" * 85)
        
        elif choice == "3":
            print("\nEncerrando interface CLI. Até a próxima.")
            break
        else:
            print("\nComando não reconhecido.")

if __name__ == "__main__":
    main()