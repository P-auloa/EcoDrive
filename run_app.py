import os
import subprocess
import time
import webbrowser

APP_URL = "http://localhost:3000"
NODE_CMD = ["npm.cmd", "run", "dev"] if os.name == "nt" else ["npm", "run", "dev"]


def start_app():
    node_process = None
    browser_opened = False

    print("[EcoDrive] Inicializando aplicacao...")

    try:
        node_process = subprocess.Popen(NODE_CMD, shell=False)

        print("[EcoDrive] Servidor iniciado.")
        print(f"[EcoDrive] Acesse: {APP_URL}")
        print("[EcoDrive] Encerrar: Ctrl+C")

        while True:
            time.sleep(1)

            if not browser_opened and node_process.poll() is None:
                webbrowser.open(APP_URL)
                browser_opened = True

            if node_process.poll() is not None:
                print(f"[AVISO] Servidor finalizado (exit code {node_process.returncode}).")
                break

    except KeyboardInterrupt:
        print("\n[EcoDrive] Encerrando aplicacao...")
    except Exception as error:
        print(f"[ERRO] Falha ao iniciar: {error}")
    finally:
        if node_process and node_process.poll() is None:
            try:
                if os.name == "nt":
                    subprocess.call(
                        ["taskkill", "/F", "/T", "/PID", str(node_process.pid)],
                        stdout=subprocess.DEVNULL,
                        stderr=subprocess.DEVNULL,
                    )
                else:
                    node_process.terminate()
            except Exception:
                pass
        print("[EcoDrive] Encerrado.")


if __name__ == "__main__":
    start_app()