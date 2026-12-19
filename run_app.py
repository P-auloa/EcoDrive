import subprocess
import sys
import time
import os
import signal

# Configurações de Caminhos e Comandos
# O main.py é o seu menu de terminal, o npm run dev lança o server.ts (Node)
PYTHON_CLI = "main.py"
NODE_CMD = ["npm", "run", "dev"]

def start_processes():
    processes = []
    
    print("\033[94m[EcoDrive] Iniciando o ecossistema híbrido...\033[0m")
    
    try:
        # 1. Iniciar o Motor/CLI Python
        # Usamos sys.executable para garantir que usa o mesmo interpretador atual
        print(f"\033[92m[1/2] Lançando Menu de Terminal ({PYTHON_CLI})...\033[0m")
        p_python = subprocess.Popen(
            [sys.executable, PYTHON_CLI],
            creationflags=subprocess.CREATE_NEW_CONSOLE if os.name == 'nt' else 0
        )
        processes.append(p_python)

        # 2. Iniciar o Servidor Node.js (Vite + API)
        # shell=True é necessário no Windows para resolver o comando 'npm'
        print(f"\033[92m[2/2] Lançando Servidor Web e Interface...\033[0m")
        p_node = subprocess.Popen(
            NODE_CMD, 
            shell=True if os.name == 'nt' else False
        )
        processes.append(p_node)

        print("\n\033[93m[SISTEMA ATIVO]\033[0m")
        print("- Web UI: http://localhost:3000")
        print("- Terminal: Utilize a janela aberta para inserções rápidas.")
        print("- Para encerrar: Feche este terminal ou pressione Ctrl+C.\n")

        # Monitoramento de vida dos processos
        while True:
            time.sleep(1)
            if p_python.poll() is not None:
                print("\033[91m[AVISO] O menu Python foi encerrado.\033[0m")
                break
            if p_node.poll() is not None:
                print("\033[91m[AVISO] O servidor Node.js parou inesperadamente.\033[0m")
                break

    except KeyboardInterrupt:
        print("\n\033[95m[EcoDrive] Encerrando processos por solicitação do utilizador...\033[0m")
    except Exception as e:
        print(f"\033[91m[ERRO FATAL] Falha ao iniciar o sistema: {e}\033[0m")
    finally:
        # Limpeza: mata todos os processos para libertar as portas e a DB
        for p in processes:
            try:
                if os.name == 'nt':
                    subprocess.call(['taskkill', '/F', '/T', '/PID', str(p.pid)], 
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                else:
                    p.terminate()
            except:
                pass
        print("\033[94m[EcoDrive] Sistema limpo e encerrado com sucesso.\033[0m")

if __name__ == "__main__":
    start_processes()