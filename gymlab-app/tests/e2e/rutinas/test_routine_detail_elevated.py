# Propósito: detalle de rutina con portada editorial y filas hairline (sin panel-elevated ni glows)
# Cubre: T8/F132.3 · Ejecutar: python tests/e2e/scripts/with_server.py tests/e2e/rutinas/test_routine_detail_elevated.py
"""T8 (actualizado al rediseño F132.3): superficie del detalle de rutina.

`c908e440` («detalle de rutina con portada editorial y filas hairline», F132.3)
reemplazó el `.panel-elevated` (sombra profunda + foco de luz radial) del detalle
por la portada editorial `RoutineHero` y filas hairline: Nocturno Minimal prohíbe
glows. Se verifica en /rutinas/ppl-volumen que la portada `[data-testid=routine-hero]`
está con su imagen y sin sombra, y que el detalle ya no usa `.panel-elevated`.
"""
import os
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from playwright.sync_api import sync_playwright

PORT = os.environ.get("E2E_PORT", "5173")
BASE = f"http://localhost:{PORT}"


def main() -> int:
    errors = []
    shots = os.path.join(tempfile.gettempdir(), "opencode", "rutinas-e2e")
    os.makedirs(shots, exist_ok=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 375, "height": 812})
        page.goto(f"{BASE}/rutinas/ppl-volumen")
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(800)

        hero = page.locator('[data-testid="routine-hero"]')
        if hero.count() == 0:
            errors.append("No hay portada editorial ([data-testid=routine-hero]) en RutinaDetailPage")
        else:
            img = hero.first.locator(".routine-cover img")
            if img.count() == 0:
                errors.append("la portada editorial no tiene imagen de portada (.routine-cover img)")
            shadow = hero.first.evaluate("el => window.getComputedStyle(el).boxShadow")
            print(f"  portada routine-hero shadow: {shadow}")
            if shadow not in ("none", ""):
                errors.append(f"la portada editorial tiene sombra (Nocturno Minimal sin glows): {shadow}")

        elevated = page.locator(".panel-elevated")
        if elevated.count() != 0:
            errors.append("quedó .panel-elevated en RutinaDetailPage (reemplazado por portada editorial + filas hairline, c908e440)")

        page.screenshot(path=os.path.join(shots, "t8_detail_phone.png"), full_page=True)
        browser.close()

    print("\n=== RESULTADO T8 ===")
    if errors:
        print(f"FALLO: {errors}")
        return 1
    print("T8 PASSED — portada editorial del detalle OK (375x812)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
