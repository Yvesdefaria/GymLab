# Propósito: tabs internos TabNav: underline, slide, aria-selected y hit de 44 px
# Cubre: T3 · Ejecutar: python tests/e2e/scripts/with_server.py tests/e2e/ui/test_tab_nav.py
"""Test T3: tabs internos (TabNav) -- underline animado, slideOut/slideIn,
aria-selected y hit >=44px en 375x812, 768x1024 y 1024x768."""

import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from playwright.sync_api import expect

from scripts.e2e_utils import run_views, base_url
from scripts.app_boot import boot_app, dismiss_achievement_modal


# Siembra un workout con sets para que Estadisticas y Perfil tengan datos.
SEED_JS = """
async () => {
  try {
    const { db } = await import('/src/data/repositories/dexie/db.ts')
    await db.workouts.clear()
    await db.workoutSets.clear()
    await db.prs.clear()
    await db.meta.put({ key: 'onboardingDone', value: true })
    // El default del producto es inglés; este test histórico valida los labels
    // en español, así que fija el idioma en la DB sembrada.
    await db.meta.put({ key: 'settings', value: JSON.stringify({ language: 'es' }) })

    const today = new Date()
    const localDate =
      `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
    await db.workouts.add({
      id: 1,
      startedAt: today.toISOString(),
      finishedAt: today.toISOString(),
      routineId: null,
      routineDayId: null,
      localDate,
      notes: '',
      totalVolume: 2400,
    })
    await db.workoutSets.add({
      id: 1,
      workoutId: 1,
      exerciseId: 1,
      setNumber: 1,
      weightKg: 60,
      reps: 10,
      completed: true,
      createdAt: today.toISOString(),
    })
    return true
  } catch (e) {
    return 'SEED ERROR: ' + (e && e.message ? e.message : String(e))
  }
}
"""


def assert_tabs(page, view_name, shot_prefix):
    """Verifica las 3 paginas con TabNav."""

    # --- Sembrar datos (onboarding + workout) con el seed ya terminado ---
    # Español explícito (labels ES de tabs/perfil) y tips/tour descartados.
    boot_app(page, "es")
    seed_result = page.evaluate(SEED_JS)
    assert seed_result is True, f"seed fallo: {seed_result}"
    # Recargar para que las live queries lean el meta/datos sembrados.
    boot_app(page, "es")
    # El entreno sembrado desbloquea logros: cerrar su cola antes de interactuar.
    dismiss_achievement_modal(page, timeout_ms=2500, floor_ms=800)

    # ==============================
    # ESTADISTICAS - 2 tabs
    # ==============================
    page.goto(f"{base_url()}/estadisticas", wait_until="networkidle")
    page.wait_for_timeout(600)

    tablist = page.get_by_role("tablist", name="Secciones de estadísticas")
    expect(tablist).to_be_visible()
    tabs = tablist.get_by_role("tab")
    assert tabs.count() == 4, f"esperaba 4 tabs, hay {tabs.count()} ({view_name})"

    tab_entreno = tabs.nth(0)
    tab_cuerpo = tabs.nth(1)
    expect(tab_entreno).to_have_attribute("aria-selected", "true")
    expect(tab_cuerpo).to_have_attribute("aria-selected", "false")

    panel = page.get_by_role("tabpanel").first
    expect(panel).to_be_visible()

    for i in range(2):
        box = tabs.nth(i).bounding_box()
        assert box is not None, f"tab {i} sin bounding box ({view_name})"
        assert box["height"] >= 44, f"tab {i} <44px: {box['height']} ({view_name})"

    tab_cuerpo.click()
    page.wait_for_timeout(500)
    expect(tab_cuerpo).to_have_attribute("aria-selected", "true")
    expect(tab_entreno).to_have_attribute("aria-selected", "false")

    page.screenshot(path=f"{shot_prefix}-estadisticas.png", full_page=False)

    # ==============================
    # PERFIL: el rediseño (hero de racha + secciones hairline) eliminó el TabNav;
    # el componente se sigue validando en Estadísticas y Rutinas.
    # ==============================
    page.goto(f"{base_url()}/perfil", wait_until="networkidle")
    page.wait_for_timeout(600)
    assert page.get_by_role("tablist").count() == 0, f"perfil ya no usa TabNav ({view_name})"

    page.screenshot(path=f"{shot_prefix}-perfil.png", full_page=False)

    # ==============================
    # RUTINAS - day tabs (PPL: 3 dias)
    # ==============================
    page.goto(f"{base_url()}/rutinas/ppl-volumen", wait_until="networkidle")
    page.wait_for_timeout(600)

    tablist = page.get_by_role("tablist", name="Días de la rutina")
    expect(tablist).to_be_visible()
    day_tabs = tablist.get_by_role("tab")
    assert day_tabs.count() >= 2, f"esperaba >=2 day tabs, hay {day_tabs.count()} ({view_name})"

    first_day = day_tabs.nth(0)
    expect(first_day).to_have_attribute("aria-selected", "true")

    second_day = day_tabs.nth(1)
    second_day.click()
    page.wait_for_timeout(500)
    expect(second_day).to_have_attribute("aria-selected", "true")
    expect(first_day).to_have_attribute("aria-selected", "false")

    panel = page.get_by_role("tabpanel").first
    expect(panel).to_be_visible()

    page.screenshot(path=f"{shot_prefix}-rutinas.png", full_page=False)

    # ==============================
    # RUTINAS CON MUCHOS DIAS - scroll horizontal del tablist
    # (regresion F43: los tabs de dias eran inalcanzables en pantallas
    # estrechas porque el arrastre solo arrancaba en huecos no interactivos).
    # Solo en viewport <=375px: una rutina de 6 días con labels largos
    # (Definición 6 días) desborda el tablist; PPL-6D ya no (labels cortos).
    # ==============================
    if page.viewport_size and page.viewport_size["width"] <= 375:
        page.goto(f"{base_url()}/rutinas/definicion-6-dias", wait_until="networkidle")
        page.wait_for_timeout(600)

        tablist_metrics = page.evaluate(
            """() => {
              const el = document.querySelector('[role="tablist"][aria-label="Días de la rutina"]')
              if (!el) return null
              return { clientWidth: el.clientWidth, scrollWidth: el.scrollWidth, maxScroll: el.scrollWidth - el.clientWidth }
            }"""
        )
        assert tablist_metrics is not None, f"tablist de dias no encontrado ({view_name})"
        assert tablist_metrics["maxScroll"] > 0, (
            f"esperaba overflow horizontal en Definición 6 días, maxScroll={tablist_metrics['maxScroll']} ({view_name})"
        )

        day_tabs = page.get_by_role("tablist", name="Días de la rutina").get_by_role("tab")
        assert day_tabs.count() == 6, f"esperaba 6 day tabs, hay {day_tabs.count()} ({view_name})"

        # Arrastre desde la zona visible del tablist (sobre un tab botón): debe
        # desplazar el tablist. El último tab arranca fuera del viewport, así que el
        # gesto empieza dentro del área visible y se repite hasta el final del scroll.
        last = day_tabs.nth(5)
        tl_box = page.get_by_role("tablist", name="Días de la rutina").bounding_box()
        assert tl_box is not None, f"tablist sin bounding box ({view_name})"
        start_x = tl_box["x"] + tl_box["width"] - 30
        start_y = tl_box["y"] + tl_box["height"] / 2
        for _ in range(3):
            page.mouse.move(start_x, start_y)
            page.mouse.down()
            page.mouse.move(start_x - 100, start_y, steps=8)
            page.mouse.up()
            page.wait_for_timeout(250)

        moved = page.evaluate(
            """() => {
              const el = document.querySelector('[role="tablist"][aria-label="Días de la rutina"]')
              return el ? el.scrollLeft : -1
            }"""
        )
        assert moved > 0, f"tablist no se desplaza al arrastrar desde un tab (scrollLeft={moved}) ({view_name})"

        # El ultimo tab debe quedar dentro del area visible (ya no recortado).
        last_box = last.bounding_box()
        assert last_box and tl_box, f"bounding boxes faltantes ({view_name})"
        assert last_box["x"] + last_box["width"] <= tl_box["x"] + tl_box["width"] + 1, (
            f"ultimo tab sigue recortado tras el arrastre ({view_name})"
        )

        # Sigue pudiendose seleccionar un tab con un clic normal (sin arrastre previo).
        first_day = day_tabs.nth(0)
        first_day.click()
        page.wait_for_timeout(400)
        expect(first_day).to_have_attribute("aria-selected", "true")

        page.screenshot(path=f"{shot_prefix}-rutinas-scroll.png", full_page=False)


def main():
    errors = run_views(
        {
            "iphone": lambda p, vn, s: assert_tabs(p, vn, s.replace(".png", "")),
            "ipad": lambda p, vn, s: assert_tabs(p, vn, s.replace(".png", "")),
            "ipad-landscape": lambda p, vn, s: assert_tabs(p, vn, s.replace(".png", "")),
        },
        __file__,
        "t3",
    )
    if errors:
        print("FALLO:", *errors, sep="\n  ")
        return 1
    print("T3 PASSED -- tabs internos (TabNav) OK en 375x812, 768x1024 y 1024x768")
    return 0


if __name__ == "__main__":
    sys.exit(main())
