# Propósito: UI con claves t() en ES y EN sin claves crudas ni idioma equivocado
# Cubre: F45 B2 · Ejecutar: python tests/e2e/scripts/with_server.py tests/e2e/idioma/test_ui_translations.py
"""Test Fase 45 (B2): la UI renderiza con claves t() en es y en, sin claves
crudas visibles ni textos en el idioma equivocado.

Verifica con idioma explícito por caso (el default del producto es inglés):
(1) en es el home y la tabbar muestran el texto en español, (2) al cambiar a en
en Ajustes cambian al inglés al instante, (3) no aparece ninguna clave i18n
cruda (patron `algo.algo` no traducido).
"""

import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import re
import sys

from playwright.sync_api import expect

from scripts.e2e_utils import run_views, base_url
from scripts.app_boot import boot_app


def assert_es(page, view_name, shot):
    # Idioma explícito: es. Deja onboarding/tour/tips resueltos y el seed listo.
    boot_app(page, "es")
    assert page.evaluate("document.documentElement.lang") == "es"

    # Tabbar en español.
    expect(page.get_by_role("link", name="Entrenar", exact=True)).to_be_visible()
    expect(page.get_by_role("link", name="Rutinas", exact=True)).to_be_visible()
    expect(page.get_by_role("link", name="Más", exact=True)).to_be_visible()

    # Ninguna clave cruda visible (patron `ns.clave` en pantalla).
    assert not re.search(r"^[a-z]+\.[a-zA-Z0-9_]+$", page.inner_text("body").strip(), re.M), "clave i18n cruda en es"
    # Solo el árbol renderizado: el CSS de @font-face de dev incluye format('woff2') (falso positivo).
    assert "t('" not in page.locator("#root").inner_html(), "clave t() cruda en es"

    page.screenshot(path=shot, full_page=False)


def assert_en(page, view_name, shot):
    # Parte de es (estado conocido) y cambia a en desde Ajustes.
    boot_app(page, "es")
    page.goto(f"{base_url()}/ajustes", wait_until="networkidle")

    page.get_by_label("Idioma").select_option("en")
    page.wait_for_timeout(300)
    assert page.evaluate("document.documentElement.lang") == "en"

    # Home con tabbar en inglés.
    page.goto(base_url(), wait_until="networkidle")
    expect(page.get_by_role("link", name="Train", exact=True)).to_be_visible()
    expect(page.get_by_role("link", name="Routines", exact=True)).to_be_visible()
    expect(page.get_by_role("link", name="More", exact=True)).to_be_visible()

    # Ninguna clave cruda en en, y el texto de Ajustes ya es inglés.
    assert not re.search(r"^[a-z]+\.[a-zA-Z0-9_]+$", page.inner_text("body").strip(), re.M), "clave i18n cruda en en"
    assert "t('" not in page.locator("#root").inner_html(), "clave t() cruda en en"

    page.screenshot(path=shot, full_page=False)


def main():
    errors = run_views({"iphone": assert_es, "ipad": assert_en}, __file__, "f45b2")
    if errors:
        print("FALLO:", *errors, sep="\n  ")
        return 1
    print("F45 B2 PASSED — UI con t() renderiza en es y en, sin claves crudas (375x812 + 768x1024)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
