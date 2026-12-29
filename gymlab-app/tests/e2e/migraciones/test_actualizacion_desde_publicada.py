# Propósito: quien usa la versión publicada abre la nueva y no pierde ningún dato: cada fila y campo sigue igual, hay copia previa y la app arranca.
# Cubre: F148.5, F150 U2-U3, F161 (esquema v21 publicado → actual) · Ejecutar: python tests/e2e/scripts/run_suite.py tests/e2e/migraciones/test_actualizacion_desde_publicada.py
"""Actualización real en navegador desde el esquema publicado.

1. Una página crea `GymLabDB` con el esquema v21 (el de `origin/main`) y datos en todas las tablas.
2. La app nueva abre esa base: guarda la copia previa, migra, resiembra el catálogo y arranca.
3. Se compara cada fila de las tablas del usuario campo por campo, dos veces (con una recarga).

Al publicar una versión nueva, subir PUBLISHED_VERSION a la de `main`.
"""
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from playwright.sync_api import sync_playwright

from scripts.app_boot import wait_for_seed_ready

PUBLISHED_VERSION = 21
BASE = f"http://localhost:{os.environ.get('E2E_PORT', '5173')}"
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
MIGRATIONS = os.path.join(ROOT, "src", "data", "repositories", "dexie", "migrations.ts")

# Lo que escribió el usuario. El catálogo (ejercicios, artículos, guías…) se resiembra.
USER_TABLES = [
    "workouts", "workoutSets", "prs", "bodyWeight", "bodyMeasurements", "skinfolds",
    "dailySteps", "sessionJournals", "benchmarkResults", "mealEntries", "supplements",
    "progressPhotos", "workoutTemplates", "periodizationPlans", "exerciseNotes",
    "profile", "activeProgram",
]
# La versión nueva deja una sola fila por día; la repetida queda en la copia previa.
PER_DAY = ["bodyWeight", "bodyMeasurements", "skinfolds"]

READ_JS = """async (name) => {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open(name); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  const plain = async (v) => {
    if (v instanceof Blob) return { blob: [...new Uint8Array(await v.arrayBuffer())], type: v.type };
    if (Array.isArray(v)) return Promise.all(v.map(plain));
    if (v && typeof v === 'object') {
      const out = {}; for (const [k, x] of Object.entries(v)) out[k] = await plain(x); return out;
    }
    return v;
  };
  const tables = {};
  for (const store of db.objectStoreNames) {
    const rows = await new Promise((res, rej) => {
      const q = db.transaction(store).objectStore(store).getAll();
      q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error);
    });
    tables[store] = await plain(rows);
  }
  const version = db.version / 10; db.close();
  return { version, tables };
}"""


def current_version():
    with open(MIGRATIONS, encoding="utf-8") as handle:
        return max(int(n) for n in re.findall(r"\.version\((\d+)\)", handle.read()))


def key_of(table, row):
    return row["exerciseId"] if table == "exerciseNotes" else row["id"]


def compare(before, after, dropped, label):
    problems = []
    for table in USER_TABLES:
        old = {key_of(table, r): r for r in before[table]}
        new = {key_of(table, r): r for r in after.get(table, [])}
        gone = {dropped[table]} if table in PER_DAY else set()
        for key, row in old.items():
            if key in gone:
                continue
            if key not in new:
                problems.append(f"{label}: falta {table}/{key}")
                continue
            for field, value in row.items():
                if new[key].get(field) != value:
                    problems.append(f"{label}: {table}/{key}.{field} era {value!r} y es {new[key].get(field)!r}")
    # Rutinas propias, y ejercicios añadidos por el usuario a rutinas predefinidas.
    for table in ("routines", "routineDays", "routineItems"):
        new = {r["id"]: r for r in after[table]}
        for row in (r for r in before[table] if r["id"] >= 10000):
            changed = [f for f, v in row.items() if new.get(row["id"], {}).get(f) != v]
            if changed:
                problems.append(f"{label}: {table}/{row['id']} falta o cambió en {changed}")
    return problems


def main():
    errors = []
    target = current_version()
    assert target > PUBLISHED_VERSION, f"no hay nada que migrar: {PUBLISHED_VERSION} → {target}"
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 375, "height": 812})
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.goto(f"{BASE}/tests/e2e/fixtures/migration-seed-published.html?version={PUBLISHED_VERSION}")
        page.wait_for_selector("text=listo", timeout=60000)
        dropped = page.evaluate("() => window.droppedDuplicateIds")
        before = page.evaluate(READ_JS, "GymLabDB")
        assert before["version"] == PUBLISHED_VERSION, before["version"]
        empty = [t for t in USER_TABLES if not before["tables"].get(t)]
        assert not empty, f"control: tablas sin datos de partida {empty}"

        page.goto(f"{BASE}/", wait_until="load")
        wait_for_seed_ready(page)
        for label in ("primera apertura", "tras recargar"):
            page.wait_for_function("() => document.querySelector('#root')?.innerText.trim().length > 0", timeout=20000)
            after = page.evaluate(READ_JS, "GymLabDB")
            if after["version"] != target:
                errors.append(f"{label}: versión {after['version']}, se esperaba {target}")
            errors += compare(before["tables"], after["tables"], dropped, label)
            page.reload(wait_until="load")
            wait_for_seed_ready(page)

        # La copia previa conserva todo, también las filas repetidas que la migración descarta.
        backup = page.evaluate(READ_JS, "GymLabBackup")["tables"]
        snapshot = backup["snapshots"][-1]
        if (snapshot["fromVersion"], snapshot["toVersion"]) != (PUBLISHED_VERSION, target):
            errors.append(f"copia previa: {snapshot['fromVersion']} → {snapshot['toVersion']}")
        for table, count in snapshot["tableCounts"].items():
            if count != len(before["tables"][table]):
                errors.append(f"copia previa: {table} tiene {count} filas, eran {len(before['tables'][table])}")
        browser.close()

    for error in errors[:40]:
        print(f"FALLO: {error}")
    if errors:
        return 1
    rows = sum(len(before["tables"][t]) for t in USER_TABLES)
    print(f"OK v{PUBLISHED_VERSION} → v{target}: {rows} filas en {len(USER_TABLES)} tablas sin cambios")
    return 0


if __name__ == "__main__":
    sys.exit(main())
