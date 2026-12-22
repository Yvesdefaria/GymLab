# Propósito: logros repetibles: base persistida de 49, claim sesiones-50:total:1 y recarga sin duplicar
# Cubre: T11/F158 · Ejecutar: python tests/e2e/scripts/with_server.py tests/e2e/logros/test_achievement_accumulation.py
"""T11 (logros repetibles, paso 1): acumulación real con base persistida.

Simula la actualización de un usuario con historial (el caso que importa): la
app arranca con 49 sesiones y SIN estado de F158 en meta.

  A1. Al activar, la base de `sesiones-50` se persiste en 49 (no se premia el
      historial previo): no hay claim de `sesiones-50` y la barra marca 0 de 50.
  A2. Con 50 sesiones más (99 en total) aparece exactamente
      `sesiones-50:total:1`, el modal lo celebra y el detalle muestra ×1.
  A3. Recargar no duplica el claim, no vuelve a anunciarlo y no mueve la base.

Uso: python tests/e2e/scripts/with_server.py tests/e2e/test_t11_acumulacion.py --port 5220
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from playwright.sync_api import sync_playwright

# Reorganización de tests (32ab7cf3): test_f158_claims.py pasó a logros/test_achievement_claims.py.
# Se importa por su nombre de módulo: el directorio del script ya está en sys.path.
from test_achievement_claims import BASE, MODAL, OPEN_DB_JS, wait_app

# Sesiones cada 3 días en 2025: muy anteriores a la activación, así que solo
# cuentan para las acumulativas (los ciclos de período/bloque no se pagan).
def seed_workouts_js(first_id: int, count: int, reset_f158: bool) -> str:
    reset = """
    const meta = tx.objectStore('meta');
    for (const key of ['achievementClaimsActivatedAt', 'achievementCumulativeBase', 'achievementPolicyActivation', 'achievementPrBase', 'unlockedAchievements', 'achievementCounts', 'achievementSnapshot', 'collectibles']) meta.delete(key);
    tx.objectStore('achievementClaims').clear();
""" if reset_f158 else ""
    return """async () => {
""" + OPEN_DB_JS + """
  const db = await openDb();
  const pad = (n) => String(n).padStart(2, '0');
  await new Promise((res, rej) => {
    const tx = db.transaction(['workouts', 'meta', 'achievementClaims'], 'readwrite');
    for (let i = 0; i < %d; i++) {
      const id = %d + i;
      const d = new Date(2025, 0, 1 + id * 3, 12);
      const localDate = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      tx.objectStore('workouts').put({ id, startedAt: `${localDate}T10:00:00.000Z`, finishedAt: `${localDate}T11:00:00.000Z`, routineId: null, routineDayId: null, localDate, notes: '', totalVolume: 0 });
    }
    tx.objectStore('meta').put({ key: 'onboardingDone', value: 'true' });
    tx.objectStore('meta').put({ key: 'settings', value: JSON.stringify({ language: 'es', showSectionTips: false }) });
""" % (count, first_id) + reset + """
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  return true;
}"""


READ_JS = """async () => {
""" + OPEN_DB_JS + """
  const db = await openDb();
  const readAll = (store) => new Promise((res, rej) => {
    const r = db.transaction(store, 'readonly').objectStore(store).getAll();
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const claims = await readAll('achievementClaims');
  const meta = await readAll('meta');
  const base = meta.find((m) => m.key === 'achievementCumulativeBase');
  return {
    sesiones: claims.filter((c) => c.achievementId === 'sesiones-50').map((c) => c.claimKey).sort(),
    base: base ? JSON.parse(base.value) : null,
  };
}"""


def wait_state(page, predicate, timeout_ms=25000):
    state = None
    for _ in range(timeout_ms // 300):
        state = page.evaluate(READ_JS)
        if predicate(state):
            return state
        page.wait_for_timeout(300)
    return state


def drain_modal(page):
    """Recorre la cola del modal de logros y devuelve los ids anunciados."""
    seen = []
    for _ in range(40):
        dialog = page.locator(MODAL)
        if dialog.count() == 0:
            break
        medal = dialog.first.locator("[data-achievement]").first
        if medal.count() > 0:
            seen.append(medal.get_attribute("data-achievement"))
        dialog.first.locator("button").first.click(timeout=3000)
        page.wait_for_timeout(400)
    return seen


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 375, "height": 812})
        pageerrors = []
        page.on("pageerror", lambda e: pageerrors.append(f"pageerror: {e}"))
        try:
            page.goto(BASE, wait_until="load", timeout=60000)
            wait_app(page)

            # A1: 49 sesiones previas, sin estado de F158 ⇒ activación con historial.
            page.evaluate(seed_workouts_js(1, 49, reset_f158=True))
            page.reload(wait_until="load")
            wait_app(page)
            state = wait_state(page, lambda s: s["base"] is not None and "sesiones-50" in s["base"])
            if not state["base"] or state["base"].get("sesiones-50") != 49:
                errors.append(f"A1: base de sesiones-50 != 49: {state['base']}")
            page.wait_for_timeout(1500)
            drain_modal(page)
            state = page.evaluate(READ_JS)
            if state["sesiones"]:
                errors.append(f"A1: el historial previo pagó sesiones-50: {state['sesiones']}")
            page.goto(f"{BASE}/logros", wait_until="load")
            wait_app(page)
            bar = page.locator('[data-progress="sesiones-50"]').first
            if bar.count() == 0 or bar.get_attribute("aria-valuenow") != "0":
                errors.append(f"A1: barra de sesiones-50 != 0: {bar.count() and bar.get_attribute('aria-valuenow')}")

            # A2: 50 sesiones más ⇒ 99 - 49 = 50 ⇒ un solo claim acumulado.
            page.evaluate(seed_workouts_js(50, 50, reset_f158=False))
            page.reload(wait_until="load")
            wait_app(page)
            state = wait_state(page, lambda s: len(s["sesiones"]) >= 1)
            if state["sesiones"] != ["sesiones-50:total:1"]:
                errors.append(f"A2: claims de sesiones-50 != [total:1]: {state['sesiones']}")
            page.wait_for_timeout(800)
            announced = drain_modal(page)
            if "sesiones-50" not in announced:
                errors.append(f"A2: el modal no anunció sesiones-50: {announced}")
            page.goto(f"{BASE}/logros", wait_until="load")
            wait_app(page)
            page.locator('[data-open-achievement="sesiones-50"]').first.click()
            page.wait_for_timeout(600)
            if page.locator('[data-times-earned="1"]').count() == 0:
                errors.append("A2: el detalle de sesiones-50 no muestra ×1")

            # A3: recargar no duplica, no re-anuncia ni mueve la base.
            page.reload(wait_until="load")
            wait_app(page)
            page.wait_for_timeout(2500)
            if page.locator(MODAL).count() != 0:
                errors.append(f"A3: el modal reapareció tras recargar: {drain_modal(page)}")
            state = page.evaluate(READ_JS)
            if state["sesiones"] != ["sesiones-50:total:1"]:
                errors.append(f"A3: recargar alteró los claims: {state['sesiones']}")
            if not state["base"] or state["base"].get("sesiones-50") != 49:
                errors.append(f"A3: la base se movió tras recargar: {state['base']}")
        except Exception as exc:  # noqa: BLE001 — se reporta como fallo del e2e
            errors.append(f"Exception: {exc}")
        finally:
            browser.close()

    errors.extend(pageerrors)
    if errors:
        print("ERRORS:")
        for error in errors:
            print(f"  - {error}")
        return 1
    print("ALL OK")
    return 0


if __name__ == "__main__":
    sys.exit(main())
