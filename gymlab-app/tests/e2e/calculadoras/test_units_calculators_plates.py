# Propósito: Calculadoras y discos siguen la unidad elegida: en libras 1RM y calculadora de discos usan lb, persisten tras recargar y al volver a kg recuperan sus textos y valores.
# Cubre: F160 T5 (S1) · Ejecutar: python tests/e2e/scripts/run_suite.py tests/e2e/calculadoras
"""Fase 160 T5 (S1): unidades en calculadoras y discos.

Verifica:
- Cambiar Unidades de peso a libras en Ajustes persiste.
- /calculadoras/1rm en lb pide lb, calcula con kg equivalentes y el input no deriva (135 lb sigue siendo 135).
- La calculadora de discos en lb muestra barra de 45 lb y total en lb para 135 lb.
- Tras recargar, la unidad sigue en lb.
- Al volver a kg, 1RM y discos conservan los valores y unidades de siempre.
- 0 errores de consola.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from playwright.sync_api import sync_playwright

from scripts.app_boot import boot_app

BASE = f"http://localhost:{os.environ.get('E2E_PORT', '5173')}"


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 375, "height": 812})
        console_errors = []
        page.on(
            "console",
            lambda m: console_errors.append(f"console.{m.type}: {m.text}")
            if m.type == "error"
            else None,
        )
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))

        try:
            boot_app(page, "es")

            # 1) Ajustes: cambiar a libras.
            page.goto(f"{BASE}/ajustes", wait_until="networkidle")
            page.wait_for_timeout(800)
            units = page.get_by_label("Unidades de peso")
            units.select_option("lb")
            page.wait_for_timeout(800)

            # 2) 1RM en libras: 135 lb × 5 reps -> Brzycki 68.9 kg -> 151.9 lb.
            page.goto(f"{BASE}/calculadoras/1rm", wait_until="networkidle")
            page.wait_for_timeout(900)
            weight = page.locator('input[placeholder="80"]')
            weight.fill("135")
            page.locator('input[placeholder="5"]').fill("5")
            page.locator("h1").click()
            page.wait_for_timeout(400)
            if weight.input_value() != "135":
                errors.append(f"1rm lb: input derivó a '{weight.input_value()}'")
            body = page.inner_text("body")
            if "151,9 lb" not in body:
                errors.append("1rm lb: falta el resultado '151,9 lb'")
            if "Fórmula de Brzycki: 151,9 lb" not in body:
                errors.append("1rm lb: falta la fórmula Brzycki en lb")

            # 3) Calculadora de discos en libras: 135 lb -> barra 45 lb + un disco de 45 por lado.
            page.goto(f"{BASE}/calculadoras", wait_until="networkidle")
            page.wait_for_timeout(800)
            page.get_by_role("button", name="Calculadora de discos").click()
            target = page.get_by_label("Peso objetivo (lb)")
            target.fill("135")
            page.locator('[role="dialog"] h2').first.click()
            page.wait_for_timeout(300)
            if target.input_value() != "135":
                errors.append(f"discos lb: input derivó a '{target.input_value()}'")
            modal = page.locator('[role="dialog"]').inner_text()
            if "45.0 lb" not in modal:
                errors.append("discos lb: falta la barra '45.0 lb'")
            if "135.0 lb" not in modal:
                errors.append("discos lb: falta el total '135.0 lb'")
            if "45lb ×1" not in modal:
                errors.append("discos lb: falta el disco '45lb ×1'")
            page.keyboard.press("Escape")
            page.wait_for_timeout(300)

            # 4) Recarga: la unidad lb persiste.
            page.reload(wait_until="networkidle")
            page.goto(f"{BASE}/ajustes", wait_until="networkidle")
            page.wait_for_timeout(800)
            if page.get_by_label("Unidades de peso").input_value() != "lb":
                errors.append("persistencia: la unidad no siguió en lb tras recargar")

            # 5) Volver a kg: 1RM y discos recuperan textos/valores de siempre.
            page.get_by_label("Unidades de peso").select_option("kg")
            page.wait_for_timeout(800)
            page.goto(f"{BASE}/calculadoras/1rm", wait_until="networkidle")
            page.wait_for_timeout(900)
            page.locator('input[placeholder="80"]').fill("80")
            page.locator('input[placeholder="5"]').fill("5")
            page.wait_for_timeout(400)
            body_kg = page.inner_text("body")
            if "Fórmula de Brzycki: 90 kg" not in body_kg:
                errors.append("1rm kg: falta 'Fórmula de Brzycki: 90 kg'")

            page.goto(f"{BASE}/calculadoras", wait_until="networkidle")
            page.wait_for_timeout(800)
            page.get_by_role("button", name="Calculadora de discos").click()
            target_kg = page.get_by_label("Peso objetivo (kg)")
            target_kg.fill("60")
            page.wait_for_timeout(300)
            modal_kg = page.locator('[role="dialog"]').inner_text()
            if "20.0 kg" not in modal_kg or "60.0 kg" not in modal_kg:
                errors.append("discos kg: no volvió a barra 20.0 kg / total 60.0 kg")

        except Exception as e:
            errors.append(f"Exception: {e}")
        finally:
            if console_errors:
                errors.extend(console_errors)
            page.close()
            browser.close()

    if errors:
        print("ERRORS:")
        for e in errors:
            print(f"  - {e}")
        sys.exit(1)
    print("ALL OK")


if __name__ == "__main__":
    main()
