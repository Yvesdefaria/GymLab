# Propósito: claims de logros durables: registro once, borrado que no revoca y recarga sin duplicar
# Cubre: F158 · Ejecutar: python tests/e2e/scripts/with_server.py tests/e2e/logros/test_achievement_claims.py
"""Fase 158: los claims de logros son durables y las repeticiones suman.

Reemplaza el flujo de reconciliación de F112 (D6/D7), que asumía que borrar la
actividad de origen re-bloqueaba los logros. Con claims durables eso ya no pasa:
un claim registrado no se revoca.

Escenarios (viewport 375x812, datos sembrados en IndexedDB):
  R1. Una sesión completada registra los claims `once` de primer-paso e
      inaugural (uno por logro) y el modal celebra.
  R2. Borrar esa única sesión NO revoca los claims, no dispara modales y no
      escribe el meta legacy de logros. El confirm avisa que se conservan.
  R3. Recargar no duplica ni vuelve a anunciar.
  R4. Un día elegible de 10.000+ pasos suma un claim `diez-mil-dia:day:<fecha>`;
      recargar no lo duplica.
  R5. Otro día elegible suma un segundo claim del mismo logro y /logros muestra
      el contador ×2 (repetición real, no re-logro tras pérdida).
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from playwright.sync_api import sync_playwright

PORT = os.environ.get("E2E_PORT", "5173")
BASE = f"http://localhost:{PORT}"

OPEN_DB_JS = """
  const openDb = () => new Promise((res, rej) => {
    const r = indexedDB.open('GymLabDB');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
"""

# Activación hace 10 días: deja elegibles los días sembrados sin depender del
# arranque de hoy. El bootstrap respeta una activación existente.
SEED_APP_JS = """async () => {
""" + OPEN_DB_JS + """
  const db = await openDb();
  const activation = new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10);
  await new Promise((res, rej) => {
    const tx = db.transaction(['exercises', 'meta'], 'readwrite');
    tx.objectStore('exercises').put({ id: 999, slug: 'sentadilla-f158', name: 'Sentadilla F158', muscleGroup: 'pierna', equipment: ['barra'], instructions: '', category: 'strength' });
    const meta = tx.objectStore('meta');
    meta.put({ key: 'onboardingDone', value: 'true' });
    meta.put({ key: 'settings', value: JSON.stringify({ language: 'es', units: 'kg', measurementSystem: 'metric' }) });
    meta.put({ key: 'achievementClaimsActivatedAt', value: JSON.stringify(activation) });
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  return true;
}"""

SEED_WORKOUT_JS = """async () => {
""" + OPEN_DB_JS + """
  const db = await openDb();
  const iso = new Date().toISOString();
  const localDate = new Date().toISOString().slice(0, 10);
  await new Promise((res, rej) => {
    const tx = db.transaction(['workouts', 'workoutSets'], 'readwrite');
    tx.objectStore('workouts').put({ id: 9001, startedAt: iso, finishedAt: iso, routineId: null, routineDayId: null, localDate, notes: '', totalVolume: 0 });
    tx.objectStore('workoutSets').put({ id: 9101, workoutId: 9001, exerciseId: 999, setNumber: 1, weightKg: 60, reps: 8, completed: true, createdAt: iso });
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  return true;
}"""


def seed_steps_js(days_ago: int, steps: int, row_id: int) -> str:
    return """async () => {
""" + OPEN_DB_JS + """
  const db = await openDb();
  const localDate = new Date(Date.now() - %d * 86400000).toISOString().slice(0, 10);
  await new Promise((res, rej) => {
    const tx = db.transaction(['dailySteps'], 'readwrite');
    tx.objectStore('dailySteps').put({ id: %d, localDate, steps: %d, distanceKm: %d / 1000, calories: Math.round(%d * 0.04), source: 'manual', syncedAt: new Date().toISOString() });
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  return localDate;
}""" % (days_ago, row_id, steps, steps, steps)


READ_STATE_JS = """async () => {
""" + OPEN_DB_JS + """
  const db = await openDb();
  const readAll = (store) => new Promise((res, rej) => {
    const r = db.transaction(store, 'readonly').objectStore(store).getAll();
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const claims = await readAll('achievementClaims');
  const meta = await readAll('meta');
  const parse = (key) => {
    const row = meta.find((m) => m.key === key);
    if (!row || row.value == null) return null;
    try { return JSON.parse(row.value); } catch { return row.value; }
  };
  return {
    claimKeys: claims.map((c) => c.claimKey).sort(),
    counts: claims.reduce((acc, c) => { acc[c.achievementId] = (acc[c.achievementId] || 0) + 1; return acc; }, {}),
    legacyUnlocked: parse('unlockedAchievements'),
    legacyCounts: parse('achievementCounts'),
  };
}"""

MODAL = '[role="dialog"][aria-labelledby="achievement-modal-title"]'
APP_READY_JS = "() => document.body.innerText.includes('Loading GymLab') === false && document.body.innerText.length > 200"


def wait_app(page, timeout_ms=60000):
    # El primer arranque de Vite compila el graph ESM: esperar la app montada y no
    # solo el `load` del documento.
    page.wait_for_function(APP_READY_JS, timeout=timeout_ms)
    page.wait_for_timeout(400)


def dismiss_overlays(page, timeout_ms=6000):
    deadline = timeout_ms
    while deadline > 0:
        dialog = page.locator(MODAL)
        if dialog.count() == 0:
            return
        btn = dialog.first.locator("button").last
        if btn.count() > 0:
            btn.click(timeout=2000)
        else:
            page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        deadline -= 300


def read_state(page):
    return page.evaluate(READ_STATE_JS)


def wait_for(page, predicate, label, timeout_ms=25000):
    state = None
    deadline = timeout_ms
    while deadline > 0:
        state = read_state(page)
        if predicate(state):
            return state
        page.wait_for_timeout(300)
        deadline -= 300
    return state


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
            assert page.evaluate(SEED_APP_JS) is True, "seed app fallo"
            page.reload(wait_until="load", timeout=60000)
            wait_app(page)
            assert page.evaluate(SEED_WORKOUT_JS) is True, "seed del workout fallo"
            page.reload(wait_until="load", timeout=60000)
            wait_app(page)
            dismiss_overlays(page)

            # R1 — claims `once` por logro, uno cada uno.
            state = wait_for(
                page,
                lambda s: s["claimKeys"].count("primer-paso:once") == 1
                and s["claimKeys"].count("inaugural:once") == 1,
                "R1",
            )
            if state["claimKeys"].count("primer-paso:once") != 1 or state["claimKeys"].count("inaugural:once") != 1:
                errors.append(f"R1: claims iniciales inesperados ({state['claimKeys']})")
            elif state["counts"].get("primer-paso") != 1 or state["counts"].get("inaugural") != 1:
                errors.append(f"R1: contadores iniciales inesperados ({state['counts']})")
            else:
                print("OK R1: sesión completada registra los claims once (x1)")

            # El modal de la celebración puede aparecer durante el poll: cerrarlo
            # antes de navegar al borrado.
            dismiss_overlays(page)

            # R2 — borrar la sesión no revoca claims ni escribe meta legacy.
            page.goto(f"{BASE}/entrenamiento/9001", wait_until="load", timeout=60000)
            wait_app(page)
            dismiss_overlays(page)
            delete_button = page.locator("button", has_text="Eliminar sesión").first
            delete_button.wait_for(state="visible", timeout=15000)
            delete_button.click(timeout=5000)
            page.wait_for_selector('div[role="alertdialog"]', state="visible", timeout=5000)
            confirm_text = page.locator('div[role="alertdialog"]').first.inner_text()
            if "se conservan" not in confirm_text:
                errors.append("R2: el confirm de borrado no avisa que los logros se conservan")
            page.locator('div[role="alertdialog"] button', has_text="Eliminar sesión").first.click(timeout=5000)
            page.wait_for_timeout(2000)
            if page.locator(MODAL).count() != 0:
                errors.append("R2: apareció un modal de logros tras borrar la sesión")

            state = read_state(page)
            if "primer-paso:once" not in state["claimKeys"] or "inaugural:once" not in state["claimKeys"]:
                errors.append(f"R2: los claims durables se perdieron al borrar ({state['claimKeys']})")
            elif state["legacyUnlocked"] is not None or state["legacyCounts"] is not None:
                errors.append(
                    f"R2: el camino legacy volvió a escribir meta ({state['legacyUnlocked']}, {state['legacyCounts']})"
                )
            else:
                print("OK R2: borrar la sesión conserva los claims y no toca el meta legacy")

            # R3 — recargar no duplica ni re-anuncia.
            page.reload(wait_until="load", timeout=60000)
            wait_app(page)
            if page.locator(MODAL).count() != 0:
                errors.append("R3: reapareció el modal al recargar sin logros nuevos")
            state = read_state(page)
            if state["claimKeys"].count("primer-paso:once") != 1 or state["claimKeys"].count("inaugural:once") != 1:
                errors.append(f"R3: recargar duplicó claims ({state['claimKeys']})")
            else:
                print("OK R3: recargar no duplica ni vuelve a anunciar")

            # R4 — un día elegible suma un claim de ciclo.
            day_a = page.evaluate(seed_steps_js(6, 12000, 7001))
            page.reload(wait_until="load", timeout=60000)
            wait_app(page)
            dismiss_overlays(page)
            key_a = f"diez-mil-dia:day:{day_a}"
            state = wait_for(page, lambda s: key_a in s["claimKeys"], "R4")
            if state["claimKeys"].count(key_a) != 1:
                errors.append(f"R4: falta el claim del día elegible {day_a} ({state['claimKeys']})")
            else:
                print(f"OK R4: día {day_a} suma su claim de ciclo")

            # R5 — recargar no lo duplica y otro día suma una repetición real.
            page.reload(wait_until="load", timeout=60000)
            wait_app(page)
            state = read_state(page)
            if state["claimKeys"].count(key_a) != 1:
                errors.append(f"R5: recargar duplicó el claim {key_a} ({state['claimKeys']})")
            day_b = page.evaluate(seed_steps_js(7, 11000, 7002))
            page.reload(wait_until="load", timeout=60000)
            wait_app(page)
            dismiss_overlays(page)
            key_b = f"diez-mil-dia:day:{day_b}"
            state = wait_for(page, lambda s: key_b in s["claimKeys"], "R5")
            if key_b not in state["claimKeys"] or state["claimKeys"].count(key_b) != 1:
                errors.append(f"R5: falta el segundo claim de ciclo {key_b} ({state['claimKeys']})")
            elif state["counts"].get("diez-mil-dia") != 2:
                errors.append(f"R5: el contador no quedó en 2 ({state['counts']})")
            else:
                print("OK R5: dos días elegibles = dos claims del mismo logro")

            # La galería muestra la repetición real.
            page.goto(f"{BASE}/logros", wait_until="load", timeout=60000)
            wait_app(page)
            dismiss_overlays(page)
            page.locator('[data-open-achievement="diez-mil-dia"]').first.click()
            page.wait_for_timeout(500)
            if page.locator('[data-times-earned="2"]').count() == 0:
                errors.append("R5: el detalle de /logros no muestra el contador ×2 del logro repetido")
            else:
                print("OK: /logros muestra ×2 del logro repetido")
        except Exception as e:  # noqa: BLE001
            errors.append(f"Exception: {e}")
        finally:
            errors.extend(pageerrors)
            page.close()
            browser.close()

    if errors:
        print("ERRORS:")
        for e in errors:
            print(f"  - {e}")
        return 1
    print("ALL OK: F158 claims durables y repeticiones por ciclo")
    return 0


if __name__ == "__main__":
    sys.exit(main())


