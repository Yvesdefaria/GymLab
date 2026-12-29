"""Propósito: si la marca del reset nunca se retira, abrir otra pestaña o sesión no borra las claves creadas después.
Cubre: F148.8 T1c (L10) · Ejecutar: python tests/e2e/scripts/run_suite.py tests/e2e/copias/test_reset_journal_settle.py
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from playwright.sync_api import sync_playwright

from scripts.app_boot import boot_app, wait_for_app_ready

BASE = f"http://localhost:{os.environ.get('E2E_PORT', '5173')}"
# Impide que corra el retiro de la marca (settleReset), que solo se agenda una vez.
DROP_SETTLE_JS = """(() => {
  const real = window.setTimeout;
  window.setTimeout = function (fn, ms, ...rest) {
    if (typeof fn === 'function' && String(fn).includes('no se pudo cerrar la marca')) return 0;
    return real.call(this, fn, ms, ...rest);
  };
})()"""
GOALS_JS = "() => localStorage.getItem('gymlab-goals')"
DBS_JS = "async () => (await indexedDB.databases()).map((i) => i.name)"


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 375, "height": 812})
        context.add_init_script(DROP_SETTLE_JS)
        page = context.new_page()
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        boot_app(page, "es")
        page.goto(f"{BASE}/ajustes", wait_until="load")
        page.locator("button", has_text="Resetear a estado de fábrica").first.click()
        page.locator("button", has_text="Continuar sin backup").first.click()
        page.fill("#reset-confirm-word", "BORRAR")
        page.locator('div[role="alertdialog"] button', has_text="Resetear todo").first.click()
        page.wait_for_url(f"{BASE}/", timeout=20000)
        wait_for_app_ready(page)
        page.wait_for_timeout(4000)
        if "GymLabReset" not in page.evaluate(DBS_JS):
            errors.append("control: la marca debía seguir puesta")
        page.evaluate(
            "() => localStorage.setItem('gymlab-goals', JSON.stringify({ state: { goals: { 5: 77 } }, version: 0 }))"
        )
        other = context.new_page()
        other.goto(f"{BASE}/", wait_until="load")
        wait_for_app_ready(other)
        other.wait_for_timeout(1500)
        if "77" not in (page.evaluate(GOALS_JS) or ""):
            errors.append("abrir otra pestaña borró los objetivos creados tras el reset")
        browser.close()
    for error in errors:
        print(f"FALLO: {error}")
    if not errors:
        print("ALL OK")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
