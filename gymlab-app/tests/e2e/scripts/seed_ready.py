"""Espera a que el sembrado de la app termine antes de leer o escribir IndexedDB.

El `SeedingProvider` (src/app/seeding.tsx) siembra en segundo plano y no deja
ninguna señal en `window` ni en el DOM. Su resultado observable en IndexedDB es:
la base `GymLabDB` con el esquema creado (object stores), `meta.seedVersion`
igual a `SEED_VERSION` (la escribe la transacción atómica del reseeder) y la
fila del perfil (`profileRepo.ensure()`, que corre justo después). Esperar esa
condición evita `NotFoundError: object stores was not found` (el test abría la
base antes de que Dexie creara el esquema) y que el reseed pise datos sembrados
por el test.

El valor esperado de `meta.seedVersion` se lee de la fuente
(src/data/repositories/dexie/schema.ts) en vez de hardcodearlo: al subir
`SEED_VERSION` (p. ej. '23' → '34') un número fijo deja el test colgado.

Uso:
    from scripts.seed_ready import wait_seed_ready
    page.goto(BASE, wait_until="domcontentloaded")
    wait_seed_ready(page)
    page.evaluate(SEED_JS)
"""
import re
import time
from pathlib import Path

DB_NAME = "GymLabDB"
DEFAULT_TIMEOUT_MS = 120_000

_SCHEMA_TS = Path(__file__).resolve().parents[3] / "src/data/repositories/dexie/schema.ts"


def seed_version() -> str:
    """`SEED_VERSION` vigente según la fuente de la app."""
    source = _SCHEMA_TS.read_text(encoding="utf-8")
    match = re.search(r"SEED_VERSION\s*=\s*['\"]([^'\"]+)['\"]", source)
    if not match:
        raise RuntimeError(f"no se encontró SEED_VERSION en {_SCHEMA_TS}")
    return match.group(1)


# Prueba síncrona (async en pagina) del estado del sembrado. No abre la base si
# todavía no existe: `indexedDB.open` sin versión sobre una base ausente la crea
# vacía (v1 sin stores) y adelanta un esquema que tiene que crear Dexie.
_PROBE_JS = """async ({ dbName, expected }) => {
  try {
    if (indexedDB.databases) {
      const infos = await indexedDB.databases();
      const info = infos.find((d) => d.name === dbName);
      if (!info || !info.version || info.version < 2) {
        return { ok: false, why: 'db-not-ready', version: info ? info.version : null };
      }
    }
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open(dbName);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    try {
      if (!db.objectStoreNames.contains('meta')) return { ok: false, why: 'no-meta-store' };
      const seedVersion = await new Promise((res, rej) => {
        const r = db.transaction('meta', 'readonly').objectStore('meta').get('seedVersion');
        r.onsuccess = () => res(r.result ? r.result.value : null);
        r.onerror = () => rej(r.error);
      });
      if (seedVersion !== expected) {
        return { ok: false, why: 'seed-version', seedVersion: seedVersion === undefined ? null : seedVersion };
      }
      if (!db.objectStoreNames.contains('profile')) return { ok: false, why: 'no-profile-store' };
      const hasProfile = await new Promise((res, rej) => {
        const r = db.transaction('profile', 'readonly').objectStore('profile').get(1);
        r.onsuccess = () => res(!!r.result);
        r.onerror = () => rej(r.error);
      });
      return { ok: hasProfile, why: hasProfile ? 'ready' : 'no-profile', seedVersion };
    } finally {
      db.close();
    }
  } catch (error) {
    return { ok: false, why: String(error) };
  }
}"""


def wait_seed_ready(page, timeout_ms=DEFAULT_TIMEOUT_MS, db_name=DB_NAME, expected_version=None):
    """Bloquea hasta que el seed de la app esté listo (`meta.seedVersion` + perfil).

    Devuelve el estado observado (`{"ok": True, "seedVersion": ...}`) o lanza
    AssertionError con el último estado si no llegó a tiempo.
    """
    expected = expected_version or seed_version()
    deadline = time.time() + timeout_ms / 1000
    last = None
    while time.time() < deadline:
        last = page.evaluate(_PROBE_JS, {"dbName": db_name, "expected": expected})
        if isinstance(last, dict) and last.get("ok"):
            return last
        page.wait_for_timeout(150)
    raise AssertionError(
        f"el sembrado no terminó en {timeout_ms} ms (seedVersion esperado {expected!r}): {last!r}"
    )
