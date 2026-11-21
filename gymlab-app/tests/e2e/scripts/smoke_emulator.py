"""Smoke nativo por CDP (emulador Android).

Requiere:
  - emulador con la app instalada y abierta
  - `adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>`

Comprueba que la app monta, que las rutas multi-segmento no quedan en pantalla
negra, que el mapa muscular dibuja sus músculos y que el medidor de cobertura
existe. No forma parte de la suite CI: es la verificación manual de release.
"""
import time

from playwright.sync_api import sync_playwright

CDP = "http://localhost:9222"
ROUTES = [
    "/",
    "/calculadoras/imc",
    "/rutinas/nueva",
    "/entrenamiento/active",
    "/perfil/historial",
    "/estadisticas",
    "/ejercicios",
    "/cuerpo",
    "/musculos/chest",
    "/calendario",
    "/ejercicios/press-de-pecho-con-barra",
    "/ajustes",
]

SEED_JS = """async () => {
  const openDb = () => new Promise((res, rej) => {
    const r = indexedDB.open('GymLabDB');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const db = await openDb();
  await new Promise((res, rej) => {
    const tx = db.transaction('meta', 'readwrite');
    tx.objectStore('meta').put({ key: 'onboardingDone', value: 'true' });
    tx.objectStore('meta').put({
      key: 'settings',
      value: JSON.stringify({ language: 'es', units: 'kg' }),
    });
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  db.close();
}"""


def wait_ready(page, timeout_s=90):
    """Espera a que la app salga del gate de carga (el seed en frío puede tardar)."""
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        children = page.evaluate("document.getElementById('root')?.children.length ?? 0")
        text = page.evaluate("document.body.innerText")
        if children > 0 and "Cargando GymLab" not in text and "Loading GymLab" not in text:
            return
        page.wait_for_timeout(1000)
    raise AssertionError("la app no salió del estado de carga")


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp(CDP)
        context = browser.contexts[0]
        page = context.pages[0]
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.goto("https://localhost/", wait_until="domcontentloaded")
        wait_ready(page)
        page.evaluate(SEED_JS)
        # El service worker sirve el bundle de la instalación anterior: sin esto se
        # verifica una versión vieja de la app tras un `install -r`.
        page.evaluate(
            """async () => {
              const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
              await Promise.all(regs.map((r) => r.unregister()));
              const keys = await caches.keys();
              await Promise.all(keys.map((k) => caches.delete(k)));
            }"""
        )
        page.reload(wait_until="domcontentloaded")
        wait_ready(page)

        for route in ROUTES:
            page.goto(f"https://localhost{route}", wait_until="domcontentloaded")
            wait_ready(page)
            page.wait_for_timeout(600)
            root_children = page.evaluate(
                "document.getElementById('root')?.children.length ?? 0"
            )
            body_text = page.evaluate("document.body.innerText.trim()")
            print(
                f"{route:38} root={root_children} chars={len(body_text)} title={page.title()}"
            )
            assert root_children > 0, f"pantalla negra en {route}"
            assert len(body_text) > 20, f"sin contenido en {route}"

        # Mapa muscular (F151/F154): los 18 músculos se dibujan de verdad en la WebView.
        page.goto("https://localhost/cuerpo?vista=front", wait_until="domcontentloaded")
        wait_ready(page)
        page.wait_for_timeout(800)
        front_slugs = page.evaluate(
            "[...new Set([...document.querySelectorAll('[data-muscle]')].map((e) => e.dataset.muscle))]"
        )
        has_chest = page.evaluate(
            "document.querySelectorAll('[data-muscle=\"chest\"]').length"
        )
        page.goto("https://localhost/cuerpo?vista=back", wait_until="domcontentloaded")
        wait_ready(page)
        page.wait_for_timeout(800)
        back_slugs = page.evaluate(
            "[...new Set([...document.querySelectorAll('[data-muscle]')].map((e) => e.dataset.muscle))]"
        )
        muscles = set(front_slugs) | set(back_slugs)
        print(f"mapa muscular: {len(muscles)} slugs, front={len(front_slugs)}, back={len(back_slugs)}")
        assert len(muscles) == 18, f"el mapa no dibujó los 18 músculos ({len(muscles)})"
        assert has_chest >= 1, "falta el path de pecho en la vista frontal"

        # Ficha de ejercicio: el mapa resalta los músculos reales del ejercicio (F152).
        page.goto(
            "https://localhost/ejercicios/press-de-pecho-con-barra",
            wait_until="domcontentloaded",
        )
        wait_ready(page)
        page.wait_for_timeout(800)
        focused = page.evaluate(
            "document.querySelectorAll('[data-muscle][aria-pressed=\"true\"]').length"
            + " + document.querySelectorAll('[data-muscle].opacity-40').length"
        )
        detail_text = page.evaluate("document.body.innerText.slice(0, 120)")
        print(f"ficha ejercicio: paths con foco={focused}")
        assert "no encontrado" not in detail_text.lower(), "la ficha no resolvió el slug"
        assert focused >= 1, "el mapa de la ficha no marcó ningún músculo"

        # Medidor de cobertura muscular (F153.9).
        page.goto("https://localhost/ajustes", wait_until="domcontentloaded")
        wait_ready(page)
        page.wait_for_timeout(800)
        ajustes_text = page.evaluate("document.body.innerText")
        has_coverage = "cobertura muscular" in ajustes_text.lower()
        print("cobertura:", "SÍ" if has_coverage else "NO")
        assert has_coverage, "falta el medidor de cobertura"
        assert "/807" in ajustes_text, "el medidor no muestra el total elegible sin estiramientos"
        assert "acerca de" in ajustes_text.lower(), "falta la sección de licencias"
        assert "unlicense" in ajustes_text.lower(), "falta el crédito de Free Exercise DB"

        assert not errors, f"pageerror: {errors}"
        print(f"OK smoke nativo: {len(ROUTES)} rutas, 0 pageerror")
        browser.close()


if __name__ == "__main__":
    main()
