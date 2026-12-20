# Propósito: migración Dexie v15→v18: PR por reps, warmups fuera, índice único, uid/updatedAt y volumen derivado
# Cubre: migración Dexie v15→v18 · Ejecutar: python tests/e2e/scripts/with_server.py tests/e2e/migraciones/test_calculos_migracion_v18.py
"""Migración Dexie v15 -> v18: PR por reps, warmups fuera y sync-ready.

Escenario:
  1. Un fixture HTML crea una base v15 con un workout, tres series de trabajo
     (80x5) y un warmup (40x20), y un PR viejo creado por el warmup.
  2. La app abre esa base y corre v16 (borra prs), v17 (recrea + reconstruye) y
     v18 (uid/updatedAt + elimina la cache totalVolume).
  3. Se verifica la tabla prs, el índice compuesto, el volumen derivado y la
     identidad estable de las tablas sincronizables.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from playwright.sync_api import sync_playwright

PORT = os.environ.get("E2E_PORT", "5173")
BASE = f"http://localhost:{PORT}"

READ_DB_JS = """async () => {
  const openDb = () => new Promise((res, rej) => {
    const r = indexedDB.open('GymLabDB');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const db = await openDb();
  const read = (store) => new Promise((res, rej) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => res(req.result);
    req.onerror = () => rej(req.error);
  });
  const prs = await read('prs');
  const workouts = await read('workouts');
  const sets = await read('workoutSets');
  const routines = await read('routines');
  const profile = await read('profile');
  const bodyWeight = await read('bodyWeight');
  const stores = [...db.objectStoreNames];
  const prsStore = db.transaction('prs', 'readonly').objectStore('prs');
  const indexNames = [...prsStore.indexNames];
  const idx = prsStore.index('[exerciseId+reps]');
  db.close();
  return { prs, workouts, sets, routines, profile, bodyWeight, stores, indexNames, unique: idx?.unique ?? null };
}"""


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 375, "height": 812})
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.goto(f"{BASE}/tests/e2e/fixtures/migration-seed.html")
        page.wait_for_url("**/?migrationProbe=1", timeout=30000)
        page.wait_for_function(
            "() => document.querySelector('#root')?.children.length > 0",
            timeout=20000,
        )

        data = page.evaluate(READ_DB_JS)
        prs = data["prs"]
        workouts = data["workouts"]

        print("stores:", data["stores"])
        print("prs:", prs)
        print("workouts:", workouts)

        assert "exerciseAlias" in data["stores"], "falta la tabla exerciseAlias"
        assert "[exerciseId+reps]" in data["indexNames"], "falta el índice compuesto"
        assert data["unique"] is True, "el índice compuesto debe ser único"

        assert len(prs) == 1, f"se esperaba 1 PR, llegaron {len(prs)}"
        assert prs[0]["exerciseId"] == 7
        assert prs[0]["reps"] == 5, "el warmup de 20 reps no debe ser PR"
        assert prs[0]["weightKg"] == 80
        assert "estimated1RM" not in prs[0], "el e1RM no debe persistirse"

        assert len(workouts) == 1
        derived_volume = sum(
            s["weightKg"] * s["reps"]
            for s in data["sets"]
            if s["completed"] and not s.get("isWarmup") and s["weightKg"] > 0 and s["reps"] > 0
        )
        assert derived_volume == 1200, f"volumen derivado incorrecto: {derived_volume}"
        assert "totalVolume" not in workouts[0], "la cache legacy debe haberse eliminado"

        # v18: identidad estable y timestamp en todas las tablas sincronizables.
        for row in workouts + data["sets"] + data["routines"] + data["profile"] + data["bodyWeight"]:
            assert isinstance(row.get("uid"), str) and row["uid"], f"falta uid: {row}"
            assert isinstance(row.get("updatedAt"), str) and row["updatedAt"], (
                f"falta updatedAt: {row}"
            )

        assert not errors, f"pageerror: {errors}"

        browser.close()
        print("OK migración v15 -> v18")


if __name__ == "__main__":
    main()
