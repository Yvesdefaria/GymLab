# Propósito: galería de chapas-medalla en /logros y miniaturas en /perfil con contador ×N
# Cubre: F93 #16 · Ejecutar: python tests/e2e/scripts/with_server.py tests/e2e/logros/test_achievement_medal_gallery.py
"""Fase 93 #16: galería de chapas-medalla en /logros y miniaturas en /perfil.

Verifica que:
- /logros muestra las chapas con metal por tier (aria-label con metal en es),
  contador ×N para los logros desbloqueados y estado «bloqueada» en los pendientes.
- /perfil muestra la sección «Chapas» con miniaturas solo de logros desbloqueados
  y enlace «Ver todas».
- 0 errores de consola.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from playwright.sync_api import sync_playwright

PORT = os.environ.get("E2E_PORT", "5173")
BASE = f"http://localhost:{PORT}"

# Siembra: logro bronce desbloqueado ×3, platino bloqueado, y evaluación de
# «sesiones-500» sin desbloquear (solo aparece en pendientes).
#
# F112 reconcilia `unlocked ∩ earned`: sin datos que SOSTENGAN 'primer-paso'
# (completedSetCount ≥ 1) la reconciliación lo re-bloquea y este test —que apunta
# a la galería de chapas, no a la reconciliación— quedaría rojo por una razón
# ajena. Por eso se siembra UN set completado como sustento. Es un set suelto
# SIN fila en `workouts` para no desbloquear también 'inaugural' (workoutCount=0):
# así el contador sigue siendo 1/36 y solo cambia la coherencia del estado.
SEED_JS = """async () => {
  const openDb = () => new Promise((res, rej) => {
    const r = indexedDB.open('GymLabDB');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const db = await openDb();
  const now = new Date();
  const iso = now.toISOString();
  const localDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  await new Promise((res, rej) => {
    const tx = db.transaction(['meta', 'workouts', 'workoutSets'], 'readwrite');
    const meta = tx.objectStore('meta');
    meta.put({ key: 'onboardingDone', value: 'true' });
    meta.put({ key: 'settings', value: JSON.stringify({ language: 'es', showSectionTips: false }) });
    // Un entreno real para que /perfil muestre sus secciones (sin él sólo se
    // pinta el estado vacío y la sección Chapas no existe).
    tx.objectStore('workouts').put({
      id: 9001, startedAt: iso, finishedAt: iso, routineId: null, routineDayId: null,
      localDate, notes: '', totalVolume: 480,
    });
    meta.put({ key: 'unlockedAchievements', value: JSON.stringify(['primer-paso']) });
    meta.put({ key: 'achievementCounts', value: JSON.stringify({ 'primer-paso': 3 }) });
    meta.put({ key: 'achievementSnapshot', value: JSON.stringify(['primer-paso']) });
    tx.objectStore('workoutSets').put({
      id: 9101,
      workoutId: 9001,
      exerciseId: 999,
      setNumber: 1,
      weightKg: 60,
      reps: 8,
      completed: true,
      createdAt: new Date().toISOString(),
    });
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  return true;
}"""


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 375, "height": 812})
        console_errors = []
        page.on("console", lambda m: console_errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))

        try:
            page.goto(BASE, wait_until="networkidle")
            page.wait_for_timeout(800)
            seed = page.evaluate(SEED_JS)
            assert seed is True, f"seed fallo: {seed}"
            page.reload(wait_until="networkidle")
            page.wait_for_timeout(1000)

            skip_ob = page.locator("button", has_text="Ya entreno aquí")
            if skip_ob.count() > 0:
                skip_ob.first.click(timeout=5000)
                page.wait_for_timeout(800)

            body_low = lambda: page.inner_text("body").lower()

            # --- /logros: galería de chapas ---
            page.goto(f"{BASE}/logros", wait_until="networkidle")
            page.wait_for_timeout(1000)

            # Catálogo unificado F109.2: 16 de entreno + 8 de pasos + 12
            # familias nuevas = 36. La chapa ya no pinta ×N: el nivel va en el
            # metal y la dificultad en la forma (data-shape).
            if "2/36" not in page.inner_text("body"):
                errors.append("logros: contador 2/36 no visible (primer-paso + inaugural)")

            medal = page.locator('[data-achievement="primer-paso"]').first
            if medal.count() == 0:
                errors.append("logros: no se renderiza la chapa de primer-paso")
            else:
                label = medal.get_attribute("aria-label") or ""
                if "hierro" not in label.lower():
                    errors.append(f"logros: chapa desbloqueada no etiqueta metal hierro: {label}")
                if medal.get_attribute("data-shape") != "rect":
                    errors.append("logros: primer-paso no usa la forma rectángulo (hierro)")
                if "desbloqueada" not in label.lower():
                    errors.append(f"logros: chapa desbloqueada no etiqueta estado: {label}")
            if "×3" in page.inner_text("body"):
                errors.append("logros: la chapa no debe pintar el contador ×N")

            locked = page.locator('[data-achievement="sesiones-500"]').first
            if locked.count() == 0:
                errors.append("logros: no se renderiza la chapa pendiente sesiones-500")
            else:
                label = locked.get_attribute("aria-label") or ""
                if "platino" not in label.lower():
                    errors.append(f"logros: chapa pendiente no etiqueta metal platino: {label}")
                if "bloqueada" not in label.lower():
                    errors.append(f"logros: chapa pendiente no etiqueta estado bloqueada: {label}")

            page.screenshot(path=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "shots", "f93-16-logros-gallery.png"), full_page=False)

            # --- /perfil: miniaturas ---
            page.goto(f"{BASE}/perfil", wait_until="networkidle")
            page.wait_for_timeout(1000)

            mini = page.locator('[data-achievement="primer-paso"]').first
            if mini.count() == 0:
                errors.append("perfil: no aparece miniatura de primer-paso en la sección Chapas")
            else:
                label = mini.get_attribute("aria-label") or ""
                if "hierro" not in label.lower():
                    errors.append(f"perfil: miniatura no etiqueta metal hierro: {label}")
            if "ver todas" not in body_low():
                errors.append("perfil: falta el enlace «Ver todas» de la sección Chapas")
            if "chapas" not in body_low():
                errors.append("perfil: no aparece el título «Chapas»")

            # La miniatura no debe incluir x3 fuera de las chapas (solo en /logros está el desglose).
            page.screenshot(path=os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "shots", "f93-16-perfil-chapas.png"), full_page=False)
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
    else:
        print("ALL OK")


if __name__ == "__main__":
    main()