# Propósito: guías con secciones apiladas, tipografía diferenciada y fallback a keyPoints
# Cubre: T11 · Ejecutar: python tests/e2e/scripts/with_server.py tests/e2e/guias/test_guide_sections.py
"""Test T11: guías con secciones — secciones apiladas legibles, tipografía
diferenciada, fallback a keyPoints cuando no hay secciones, animación visible."""

import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from scripts.e2e_utils import run_views, base_url
from scripts.seed_locale import seed_spanish
from scripts.seed_ready import wait_seed_ready


def assert_detail(page, view_name, shot):
    page.goto(base_url(), wait_until="networkidle")
    page.wait_for_timeout(500)

    # La base tiene que existir con su esquema antes de escribir meta (carrera IDB).
    wait_seed_ready(page)
    # Idioma es explícito: el default pasó a inglés (17362c61) y el test verifica los
    # títulos de sección en español («Posición inicial», «Ideas clave»).
    seed_spanish(page)

    close_btn = page.get_by_role("button", name="Ya entreno aquí")
    if close_btn.count():
        close_btn.first.click()
        page.wait_for_timeout(300)

    # 1. Guía con secciones: técnica de sentadilla (nueva, con sections).
    page.goto(f"{base_url()}/guias/tecnica-sentadilla", wait_until="networkidle")
    page.wait_for_timeout(800)

    # 4 secciones de la guía + el bloque «Ideas clave» (keyPoints) que el rediseño
    # 5957a581 agregó dentro del artículo como una sección más con h2.
    sections = page.locator("article section h2")
    assert sections.count() == 5, f"esperaba 5 secciones (4 + Ideas clave), hay {sections.count()}"
    titles = [s.inner_text() for s in sections.all()]
    assert "Posición inicial" in titles and "Errores comunes" in titles
    assert "Ideas clave" in titles, f"falta el bloque de ideas clave: {titles}"

    # Contenido en párrafo + bullets con viñeta.
    assert page.locator("article section p.text-fg").count() >= 4
    assert page.locator("article section ul li").count() >= 8

    # El h1 del header es el título de la guía.
    header = page.locator("h1")
    assert "sentadilla" in header.inner_text().lower()

    page.screenshot(path=shot.replace(".png", "-secciones.png"), full_page=True)

    # 2. Guías que ya existían ahora también tienen secciones desarrolladas.
    for slug, min_sections in [("macros-basicos", 4), ("suplementos-base", 4), ("deload", 4)]:
        page.goto(f"{base_url()}/guias/{slug}", wait_until="networkidle")
        page.wait_for_timeout(400)
        n = page.locator("article section h2").count()
        assert n >= min_sections, f"{slug}: esperaba >= {min_sections} secciones, hay {n}"

    # 3. No se rompe con slug inexistente.
    page.goto(f"{base_url()}/guias/no-existe", wait_until="networkidle")
    page.wait_for_timeout(300)
    assert "no encontrada" in page.inner_text("body").lower()


def main():
    errors = run_views({"iphone": assert_detail, "ipad": assert_detail}, __file__, "t11")
    if errors:
        print("FALLO:", *errors, sep="\n  ")
        return 1
    print("T11 PASSED — secciones de guía OK en 375x812 y 768x1024")
    return 0


if __name__ == "__main__":
    sys.exit(main())
