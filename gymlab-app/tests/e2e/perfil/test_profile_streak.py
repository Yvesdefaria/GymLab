# Propósito: tab Rachas del perfil: racha en semanas, grid de 30 días y progreso a insignia
# Cubre: F93 #4/#6 · Ejecutar: python tests/e2e/scripts/with_server.py tests/e2e/perfil/test_profile_streak.py
"""Fase 93 #4/#6: tab Rachas del perfil expandida (racha por semanas cumplidas).

Verifica que /perfil muestra (el rediseño del perfil eliminó el tab «Rachas» y
llevó el hero directo a la página): racha actual/máxima en SEMANAS, tira de
últimos 30 días con su resumen accesible, y el pie de progreso a la insignia
(4/8/16 semanas), sin errores de consola. Se siembran 3 semanas con 3 sesiones
cada una -> racha actual = 3 semanas.
"""
import sys, os, datetime, re
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from playwright.sync_api import sync_playwright

from scripts.app_boot import boot_app, dismiss_achievement_modal

PORT = os.environ.get("E2E_PORT", "5173")
BASE = f"http://localhost:{PORT}"

TODAY = datetime.date.today()


def seed_js():
    """3 semanas consecutivas (actual y 2 atras), 3 sesiones por semana (lun/mie/vie)."""
    rows = []
    n = 0
    for w in range(3):
        # Lunes de cada semana atras.
        monday = TODAY - datetime.timedelta(days=TODAY.weekday()) - datetime.timedelta(weeks=w)
        for offset in (0, 2, 4):
            d = monday + datetime.timedelta(days=offset)
            rows.append(
                f"put('workouts', {{ id: {9000 + n}, startedAt: '{d.isoformat()}T09:00:00.000Z', finishedAt: '{d.isoformat()}T10:00:00.000Z', routineId: null, routineDayId: null, localDate: '{d.isoformat()}', notes: '', totalVolume: {3000 + n * 100} }});"
            )
            n += 1
    rows_js = "\n      ".join(rows)
    return f"""async () => {{
  const openDb = () => new Promise((res, rej) => {{
    const r = indexedDB.open('GymLabDB');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }});
  const db = await openDb();
  await new Promise((res, rej) => {{
    const tx = db.transaction(['workouts', 'meta'], 'readwrite');
    const put = (store, row) => tx.objectStore(store).put(row);
    put('meta', {{ key: 'onboardingDone', value: true }});
    {rows_js}
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  }});
  return true;
}}"""


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 375, "height": 812})
        page = context.new_page()
        console_errors = []
        page.on("console", lambda m: console_errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))

        try:
            # Español explícito (el test valida copy ES: «Rachas», «Racha actual»...).
            boot_app(page, "es")
            seed_result = page.evaluate(seed_js())
            assert seed_result is True, f"seed fallo: {seed_result}"
            boot_app(page, "es")
            # Las sesiones sembradas desbloquean logros: cerrar su modal antes de navegar.
            dismiss_achievement_modal(page, timeout_ms=2500, floor_ms=800)

            page.goto(f"{BASE}/perfil", wait_until="networkidle")
            page.wait_for_timeout(1000)
            dismiss_achievement_modal(page, timeout_ms=1500)

            body = page.inner_text("body")
            body_lower = body.lower()
            # Hero: racha actual (3 semanas) y máxima (3), ahora en la propia página.
            if not re.search(r"racha actual\s*3\s*semanas", body_lower):
                errors.append(f"Hero de racha actual no muestra las semanas (body: {body[:300]})")
            if not re.search(r"racha actual\s*3\s*semanas\s*3\s*máx\.", body_lower):
                errors.append(f"Hero de racha máxima (3 máx.) no aparece (body: {body[:300]})")
            # Tira de últimos 30 días: 30 celdas decorativas + resumen accesible «N / 30 días».
            hero = page.locator("section").filter(has_text=re.compile(r"racha actual", re.I)).first
            if hero.count() == 0:
                errors.append("Hero de racha no encontrado en /perfil")
            else:
                cells = hero.locator("div.grid > span").count()
                if cells != 30:
                    errors.append(f"La tira de 30 dias deberia tener 30 celdas, tiene {cells}")
                else:
                    print("OK: tira de 30 dias presente")
                if not re.search(r"\d+\s*/\s*30\s*días", hero.inner_text().lower()):
                    errors.append("Falta el resumen accesible «N / 30 días» del hero")
            # Pie de progreso a la insignia (racha 3 -> hito 4 semanas).
            if "insignia" in body_lower and "a 1 semana" in body_lower:
                print("OK: progreso a la insignia presente")
            else:
                errors.append("Progreso a la insignia no encontrado")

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