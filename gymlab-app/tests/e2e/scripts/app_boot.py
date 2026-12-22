"""Arranque común de los e2e: idioma explícito, onboarding/tour/tips resueltos y seed terminado.

El default del producto es inglés y el seed corre en segundo plano; los e2e no deben
competir con ese arranque. `boot_app(page, "es" | "en")` deja una página en estado
conocido:

1. espera a que el seed termine (esquema creado, `seedVersion` al día y perfil listo);
2. fija el idioma pedido (explícito, sin herencia del navegador), completa el onboarding
   y descarta tour/tips de primera vez;
3. recarga para que i18n y las live queries lean el estado nuevo y espera la shell.

Para tests que siembran datos propios:

    boot_app(page, "es")
    page.evaluate(SEED_JS)
    boot_app(page, "es")          # recarga con los datos sembrados

Los tests que necesitan el wizard abierto (p. ej. para probar enlaces legales o el
onboarding) usan `boot_app(page, "es", onboarding=False)`. El tour de primera vez se
prueba de verdad con `complete_onboarding(page)` sobre un contexto limpio.
"""
import json
import re
import time

from scripts.e2e_utils import base_url

from scripts.seed_ready import seed_version

# Fuente única: SEED_VERSION de src/data/repositories/dexie/schema.ts (via seed_ready).
SEED_VERSION = seed_version()
LANGUAGES = ("es", "en")

_READY_STATE_JS = """async (seedVersion) => {
  if (!('databases' in indexedDB)) return { ok: false, reason: 'no-databases-api' };
  const dbs = await indexedDB.databases();
  if (!dbs.some((d) => d.name === 'GymLabDB')) return { ok: false, reason: 'db-missing' };
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('GymLabDB');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  try {
    const stores = Array.from(db.objectStoreNames);
    if (!stores.includes('meta')) return { ok: false, reason: 'meta-missing' };
    const meta = await new Promise((res, rej) => {
      const q = db.transaction('meta', 'readonly').objectStore('meta').getAll();
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    const rows = Object.fromEntries(meta.map((r) => [r.key, r.value]));
    if (rows.seedVersion !== seedVersion) {
      return { ok: false, reason: 'seed-pending', seedVersion: rows.seedVersion ?? null };
    }
    if (!stores.includes('profile')) return { ok: false, reason: 'profile-store-missing' };
    const profileCount = await new Promise((res, rej) => {
      const q = db.transaction('profile', 'readonly').objectStore('profile').count();
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    if (profileCount < 1) return { ok: false, reason: 'profile-row-missing' };
    return { ok: true, seedVersion: rows.seedVersion };
  } finally {
    try { db.close(); } catch (_) {}
  }
}"""

_SHELL_READY_JS = """() => {
  const main = document.querySelector('#contenido');
  if (!main) return false;
  // SeedingGate pinta <Loader> (role=status) como hijo directo mientras el seed no está listo.
  if (main.querySelector(':scope > div[role="status"]')) return false;
  if (main.innerText.trim().length > 0) return true;
  return Boolean(main.querySelector('h1, h2, button, a, input, form'));
}"""

_READ_SETTINGS_JS = """async () => {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('GymLabDB');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  try {
    const row = await new Promise((res, rej) => {
      const q = db.transaction('meta', 'readonly').objectStore('meta').get('settings');
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
    if (!row || typeof row.value !== 'string') return {};
    try {
      const parsed = JSON.parse(row.value);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  } finally {
    try { db.close(); } catch (_) {}
  }
}"""

_WRITE_META_JS = """async (updates) => {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('GymLabDB');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  try {
    await new Promise((res, rej) => {
      const tx = db.transaction('meta', 'readwrite');
      const store = tx.objectStore('meta');
      for (const [key, value] of Object.entries(updates)) {
        if (value === null) store.delete(key);
        else store.put({ key, value });
      }
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
    return true;
  } finally {
    try { db.close(); } catch (_) {}
  }
}"""


def _poll(page, probe, timeout_ms, label):
    """Ejecuta `probe()` en la página hasta que devuelva true; tolera navegaciones en curso."""
    deadline = time.monotonic() + timeout_ms / 1000
    last = None
    while time.monotonic() < deadline:
        try:
            result = probe()
            if isinstance(result, dict):
                last = result
                if result.get("ok"):
                    return result
            elif result:
                return result
            else:
                last = result
        except Exception as error:  # noqa: BLE001 - context destroyed durante reload/navegación
            last = f"{type(error).__name__}: {error}"
        time.sleep(0.1)
    raise AssertionError(f"{label}: timeout de {timeout_ms} ms (último estado: {last!r})")


def wait_for_seed_ready(page, timeout_ms=45000):
    """Espera a que el seed de la app termine (seedVersion al día y perfil creado)."""
    return _poll(
        page,
        lambda: page.evaluate(_READY_STATE_JS, SEED_VERSION),
        timeout_ms,
        "seed de la app",
    )


def wait_for_shell_ready(page, timeout_ms=45000, lang=None):
    """Espera a que la shell tenga contenido real (fuera del gate del seed)."""

    def probe():
        if lang is not None and page.evaluate("() => document.documentElement.lang") != lang:
            return False
        return page.evaluate(_SHELL_READY_JS)

    _poll(page, probe, timeout_ms, "shell de la app")
    return True


def wait_for_app_ready(page, timeout_ms=45000, lang=None):
    """Seed terminado + shell pintada (y, si se pide, idioma aplicado)."""
    wait_for_seed_ready(page, timeout_ms=timeout_ms)
    wait_for_shell_ready(page, timeout_ms=timeout_ms, lang=lang)
    return True


def write_meta(page, values):
    """Escribe claves de `meta` como setJson (valores serializados a JSON).

    Debe llamarse con el seed ya terminado (p. ej. después de `boot_app` o
    `wait_for_app_ready`) para no competir con el reseed.
    """
    payload = {key: json.dumps(value) for key, value in values.items()}
    result = page.evaluate(_WRITE_META_JS, payload)
    assert result is True, f"no se pudo escribir meta: {result}"
    return True


def reload_app(page, timeout_ms=45000, lang=None):
    """Recarga la página y espera seed + shell listos (idioma aplicado si se indica)."""
    page.reload(wait_until="load")
    wait_for_app_ready(page, timeout_ms=timeout_ms, lang=lang)
    return True


def boot_app(page, lang, *, onboarding=True, timeout_ms=45000, url=None):
    """Deja la página en estado conocido: idioma `lang` ('es' | 'en'), onboarding hecho,
    tour/tips de primera vez descartados y seed terminado.

    - `lang` es obligatorio y explícito; nunca se infiere del navegador.
    - `onboarding=False` conserva el wizard abierto (para tests que lo prueban).
    - Respeta el resto de `settings` ya persistidos (solo fija language/showSectionTips).
    """
    if lang not in LANGUAGES:
        raise ValueError(f"idioma inválido: {lang!r} (usar uno de {LANGUAGES})")

    target = url or base_url()
    if not page.url.startswith(base_url()):
        page.goto(target, wait_until="load")

    wait_for_seed_ready(page, timeout_ms=timeout_ms)

    existing = page.evaluate(_READ_SETTINGS_JS) or {}
    settings = {**existing, "language": lang, "showSectionTips": False}
    updates = {
        "settings": json.dumps(settings),
        "tourDone": json.dumps(True),
        "tourPending": json.dumps(False),
    }
    if onboarding:
        updates["onboardingDone"] = json.dumps(True)

    payload = {key: value if isinstance(value, str) else json.dumps(value) for key, value in updates.items()}
    result = page.evaluate(_WRITE_META_JS, payload)
    assert result is True, f"no se pudo fijar el estado inicial: {result}"

    reload_app(page, timeout_ms=timeout_ms, lang=lang)
    return True


# Textos del wizard en ambos idiomas (el wizard se conduce por rol/aria-label).
_WIZARD = {
    "es": {
        "language": "Español",
        "continue": "Continuar",
        "objective": {"strength": "Fuerza"},
        "days": "{n}",
        "equipment": {"Gimnasio": "Gimnasio"},
        "units": {"kg": "Kilogramos (kg)", "lb": "Libras (lb)"},
        "sex": {"male": "Hombre", "female": "Mujer"},
        "name": "Nombre",
        "birth": "Fecha de nacimiento",
        "height": "Altura en centímetros",
        "weight": "Peso en {unit}",
        "start": "Empezar D1",
        "skip": "Ya entreno aquí",
        "dialog": "Configuración inicial",
    },
    "en": {
        "language": "English",
        "continue": "Continue",
        "objective": {"strength": "Strength"},
        "days": "{n}",
        "equipment": {"Gimnasio": "Gym"},
        "units": {"kg": "Kilograms (kg)", "lb": "Pounds (lb)"},
        "sex": {"male": "Male", "female": "Female"},
        "name": "Name",
        "birth": "Date of birth",
        "height": "Height in centimetres",
        "weight": "Weight in {unit}",
        "start": "Start D1",
        "skip": "I already train here",
        "dialog": "Initial setup",
    },
}


def complete_onboarding(
    page,
    *,
    lang="es",
    objective="strength",
    days=3,
    equipment="Gimnasio",
    units="kg",
    sex="male",
    name="Ana",
    birth_date="1996-01-15",
    height_cm="175",
    weight="80",
    timeout_ms=15000,
    wait_close=True,
):
    """Recorre el wizard de 7 pasos como un usuario y pulsa «Empezar D1».

    Deja el tour pendiente como lo haría el flujo real (el test decide si lo espera o
    lo descarta). `weight` va en la unidad elegida (`units`).
    """
    texts = _WIZARD[lang]
    dialog = page.locator(f'[role="dialog"][aria-label="{texts["dialog"]}"]')

    # Paso 1 — Idioma.
    page.get_by_role("button", name=re.compile(r"^(Español|Spanish)$")).click(timeout=timeout_ms)
    page.get_by_role("button", name=re.compile(r"^(Continuar|Continue)$")).click(timeout=timeout_ms)

    # Paso 2 — Objetivo (el nivel queda en su default: principiante).
    page.get_by_role("button", name=texts["objective"][objective], exact=True).click(timeout=timeout_ms)
    page.get_by_role("button", name=texts["continue"], exact=True).click(timeout=timeout_ms)

    # Paso 3 — Días por semana.
    page.get_by_role("button", name=re.compile(rf"^{days}\b")).first.click(timeout=timeout_ms)
    page.get_by_role("button", name=texts["continue"], exact=True).click(timeout=timeout_ms)

    # Paso 4 — Sesión (duración/cardio quedan en su default; equipamiento).
    page.get_by_role("button", name=re.compile(rf"^{re.escape(texts['equipment'][equipment])}\b")).first.click(timeout=timeout_ms)
    page.get_by_role("button", name=texts["continue"], exact=True).click(timeout=timeout_ms)

    # Paso 5 — Identidad.
    page.get_by_role("button", name=texts["units"][units], exact=True).click(timeout=timeout_ms)
    page.get_by_role("button", name=texts["sex"][sex], exact=True).click(timeout=timeout_ms)
    page.get_by_label(texts["name"], exact=True).fill(name)
    page.get_by_role("button", name=texts["continue"], exact=True).click(timeout=timeout_ms)

    # Paso 6 — Medidas.
    page.get_by_label(texts["birth"]).fill(birth_date)
    page.get_by_label(texts["height"]).fill(height_cm)
    page.get_by_label(texts["weight"].format(unit=units)).fill(str(weight))
    page.get_by_role("button", name=texts["continue"], exact=True).click(timeout=timeout_ms)

    # Paso 7 — Resumen: acepta términos y arranca el plan.
    page.get_by_role("checkbox").check(timeout=timeout_ms)
    page.get_by_role("button", name=texts["start"], exact=True).click(timeout=timeout_ms)

    if wait_close:
        dialog.wait_for(state="detached", timeout=timeout_ms)
    return True


def skip_onboarding_wizard(page, *, lang="es", timeout_ms=15000):
    """Pulsa «Ya entreno aquí» en el wizard abierto y espera a que se cierre."""
    texts = _WIZARD[lang]
    dialog = page.locator(f'[role="dialog"][aria-label="{texts["dialog"]}"]')
    dialog.get_by_role("button", name=texts["skip"], exact=True).first.click(timeout=timeout_ms)
    dialog.wait_for(state="detached", timeout=timeout_ms)
    return True


def dismiss_achievement_modal(page, timeout_ms=4000, max_items=40, floor_ms=0):
    """Vacía la cola del modal de logros si aparece (selector por estructura, sin idioma)."""
    dialog = page.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]')
    if floor_ms:
        page.wait_for_timeout(floor_ms)
    try:
        dialog.first.wait_for(state="visible", timeout=timeout_ms)
    except Exception:  # noqa: BLE001 - no apareció: nada que cerrar
        return True
    for _ in range(max_items):
        if dialog.count() == 0:
            return True
        before = dialog.first.inner_text()
        dialog.first.get_by_role("button").last.click(timeout=2000)
        try:
            page.wait_for_function(
                """(before) => {
                  const d = document.querySelector('[role="dialog"][aria-labelledby="achievement-modal-title"]');
                  return !d || d.innerText !== before;
                }""",
                arg=before,
                timeout=2000,
            )
        except Exception:  # noqa: BLE001
            pass
    return dialog.count() == 0
