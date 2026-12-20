# Propósito: pasos detallados de técnica en la ficha de ejercicio con badges y fallback a instructions
# Cubre: T7 · Ejecutar: python tests/e2e/scripts/with_server.py tests/e2e/ejercicios/test_exercise_technique_steps.py
"""Test T7: pasos detallados de técnica en la ficha de ejercicio — lista numerada,
badges de tip/warning con icono (no solo color), fallback a instructions."""

import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from playwright.sync_api import expect

from scripts.e2e_utils import run_views, base_url

# El default del producto es inglés; la ficha se verifica en español.
SEED_JS = """async () => {
  const r = indexedDB.open('GymLabDB');
  const db = await new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  await new Promise((res, rej) => {
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put({ key: 'onboardingDone', value: 'true' });
    tx.objectStore('meta').put({ key: 'settings', value: JSON.stringify({ language: 'es', showSectionTips: false }) });
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  return true;
}"""


def assert_detail(page, view_name, shot):
    page.goto(f"{base_url()}/ejercicios", wait_until="networkidle")
    page.wait_for_timeout(500)

    close_btn = page.get_by_role("button", name="Ya entreno aquí")
    if close_btn.count():
        close_btn.first.click()
        page.wait_for_timeout(300)

    # Idioma español + onboarding hecho (el default del producto es inglés).
    page.evaluate(SEED_JS)
    page.reload(wait_until="networkidle")
    page.wait_for_timeout(600)

    # 1. Abrir la ficha de un ejercicio principal con pasos (press banca).
    page.goto(f"{base_url()}/ejercicios/press-de-pecho-con-barra", wait_until="networkidle")
    page.wait_for_timeout(1200)

    # Lista numerada de pasos (sección Técnica).
    section = page.get_by_role("heading", name="Técnica", exact=True).first
    expect(section).to_be_visible()
    steps = page.locator("ol > li")
    assert steps.count() >= 4, f"esperaba >=4 pasos, hay {steps.count()}"
    # El número del paso 1 es visible (texto «1»).
    assert steps.first.locator("span").first.inner_text().strip() == "1"

    # 2. Badges de tip y warning con icono (no dependen solo del color).
    has_tip_icon = page.locator("ol svg.lucide-lightbulb").count() > 0
    has_warning_icon = page.locator("ol svg.lucide-alert-triangle").count() > 0
    assert has_tip_icon or has_warning_icon, "no hay iconos de tip/warning"
    # Al menos un aviso con texto visible (press banca tiene warning).
    warn_text = page.locator("ol p.text-danger")
    assert warn_text.count() >= 1, "press banca debería tener un warning"

    page.screenshot(path=shot.replace(".png", "-pasos.png"), full_page=False)

    # 3. Un ejercicio sin detailedSteps en el seed (aperturas en máquina) ahora
    #    muestra pasos derivados en render desde su plantilla de instrucción.
    page.goto(f"{base_url()}/ejercicios/aperturas-en-maquina", wait_until="networkidle")
    page.wait_for_timeout(800)
    section2 = page.get_by_role("heading", name="Técnica", exact=True).first
    expect(section2).to_be_visible()
    derived_steps = page.locator("ol > li")
    assert derived_steps.count() >= 3, f"esperaba pasos derivados >=3, hay {derived_steps.count()}"

    # 4. La página no lanza errores de consola (comprobado por run_views) y los
    #    pasos siguen visibles tras la animación.
    page.goto(f"{base_url()}/ejercicios/press-de-pecho-con-barra", wait_until="networkidle")
    page.wait_for_timeout(1000)
    assert page.locator("ol > li").count() >= 4


def main():
    errors = run_views({"iphone": assert_detail, "ipad": assert_detail}, __file__, "t7")
    if errors:
        print("FALLO:", *errors, sep="\n  ")
        return 1
    print("T7 PASSED — pasos detallados con badges tip/warning OK en 375x812 y 768x1024")
    return 0


if __name__ == "__main__":
    sys.exit(main())
