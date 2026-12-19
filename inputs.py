from typing import Tuple

class InputValidator:
    @staticmethod
    def validate_odometer(current: float, last: float) -> Tuple[bool, str]:
        """Garante que o odômetro é progressivo."""
        if current <= last:
            return False, f"O novo odômetro ({current}) deve ser maior que o anterior ({last})."
        return True, ""

    @staticmethod
    def get_float_input(prompt: str) -> float:
        """Captura input numérico com tratamento de exceção."""
        while True:
            try:
                val = input(f"{prompt}: ")
                return float(val.replace(',', '.'))
            except ValueError:
                print("Entrada inválida. Por favor, insira um número válido.")
