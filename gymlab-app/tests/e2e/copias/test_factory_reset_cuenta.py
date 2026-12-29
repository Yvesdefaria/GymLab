# Propósito: Reset de fábrica con cuentas locales (S1, S3, S4 y wipe interrumpido) sobre IndexedDB real: sesión activa bloquea sin borrar, otra cuenta sin subir pide segunda confirmación con cancelar, el reset borra bases/copias propias y claves de cuenta, y el marcador de wipe se completa al arrancar.
# Cubre: F148.8 T1 (S1, S3, S4, wipe interrumpido) · Ejecutar: python tests/e2e/scripts/run_suite.py tests/e2e/copias/test_factory_reset_cuenta.py
"""Fase 148.8: reset con cuentas en el teléfono (base anónima, dos cuentas y copias).

Escenarios:
  S3. Con sesión activa (activeAccountId + sesión Supabase local) el reset muestra el
      aviso de subida no disponible, no borra ninguna base ni clave y no recarga.
  S4. Sin sesión activa pero con una cuenta local que tiene outbox pendiente, el
      primer intento pide una segunda confirmación; cancelar conserva todo. Confirmar
      borra bases propias/copias, limpia claves de cuenta/sesión y conserva las de
      dispositivo permitidas y una base ajena.
  Interrumpido. Con el marcador de wipe en localStorage, recargar completa el borrado
  al arrancar antes de sembrar de nuevo la app.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from playwright.sync_api import sync_playwright

from scripts.app_boot import (
    SEED_VERSION,
    boot_app,
    dismiss_achievement_modal,
    wait_for_app_ready,
    wait_for_seed_ready,
)

PORT = os.environ.get("E2E_PORT", "5173")
BASE = f"http://localhost:{PORT}"

ID_A = "3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d"
ID_B = "11111111-2222-4333-8444-555555555555"
DB_A = f"GymLabDB__{ID_A}"
DB_B = f"GymLabDB__{ID_B}"
BACKUP_A = f"GymLabBackup__{ID_A}"
BACKUP_B = f"GymLabBackup__{ID_B}"

SEED_ANON_JS = """async () => {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('GymLabDB');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  try {
    const iso = new Date().toISOString();
    await new Promise((res, rej) => {
      const tx = db.transaction(['workouts', 'workoutSets'], 'readwrite');
      tx.objectStore('workouts').put({ id: 9001, startedAt: iso, finishedAt: iso, routineId: null, routineDayId: null, localDate: '2026-12-27', notes: 'F1488', totalVolume: 0 });
      tx.objectStore('workoutSets').put({ id: 9101, workoutId: 9001, exerciseId: 999, setNumber: 1, weightKg: 60, reps: 8, completed: true, createdAt: iso });
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  } finally {
    db.close();
  }
  window.localStorage.setItem('gymlab-goals', JSON.stringify({ state: { goals: { 999: 120 } }, version: 0 }));
  window.localStorage.setItem('gymlab-equipment', JSON.stringify({ state: { selected: ['barra'] }, version: 0 }));
  window.sessionStorage.setItem('gymLab-preloadReload', '1');
  window.localStorage.setItem('gymlab.sessionClockHighest', '2026-12-27T10:00:00.000Z');
  window.localStorage.setItem('gymlab.debug', '1');
  window.localStorage.setItem('gymlab.dev.accountsUi', '0');
  window.localStorage.setItem('otra-clave-ajena', 'sobrevive');
  return true;
}"""

SEED_DBS_JS = """async ({ idA, idB, dbA, dbB, backupA, backupB }) => {
  const create = async (name, stores) => new Promise((res, rej) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      for (const [store, opts] of Object.entries(stores)) {
        db.createObjectStore(store, opts);
      }
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const put = async (db, store, value) => new Promise((res, rej) => {
    const tx = db.transaction(store, 'readwrite');
    tx.objectStore(store).put(value);
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });

  const a = await create(dbA, {
    syncOutbox: { keyPath: 'seq', autoIncrement: true },
    syncTombstones: { keyPath: ['tableName', 'recordKey'] },
    syncState: { keyPath: 'key' },
  });
  await put(a, 'syncOutbox', { tableName: 'workouts', recordKey: 'w-pendiente', op: 'upsert', clientUpdatedAt: '2026-12-27T10:00:00.000Z', status: 'pending', attempts: 0, createdAt: '2026-12-27T10:00:00.000Z' });
  a.close();

  const b = await create(dbB, {
    syncOutbox: { keyPath: 'seq', autoIncrement: true },
    syncTombstones: { keyPath: ['tableName', 'recordKey'] },
    syncState: { keyPath: 'key' },
  });
  await put(b, 'syncState', { key: 'state', deviceId: 'd-b', lastSyncAt: '2026-12-27T10:00:00.000Z', status: 'idle' });
  b.close();

  for (const name of ['GymLabBackup', backupA, backupB]) {
    const bdb = await create(name, { snapshots: { keyPath: 'id', autoIncrement: true } });
    await put(bdb, 'snapshots', { fromVersion: 21, toVersion: 27, createdAt: '2026-12-27T10:00:00.000Z', tableCounts: {}, fingerprint: {} });
    bdb.close();
  }

  const foreign = await create('OtraAppDB', { meta: { keyPath: 'key' } });
  await put(foreign, 'meta', { key: 'ajena', value: 'se-queda' });
  foreign.close();
  return true;
}"""

NAMES_JS = """async () => {
  const infos = await indexedDB.databases();
  return infos.map((i) => i.name).filter(Boolean).sort();
}"""

STATE_JS = """async () => {
  const names = (await indexedDB.databases()).map((i) => i.name).filter(Boolean);
  const readDb = async (name, store) => {
    if (!names.includes(name)) return null;
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open(name);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    try {
      if (!db.objectStoreNames.contains(store)) return null;
      return await new Promise((res, rej) => {
        const q = db.transaction(store, 'readonly').objectStore(store).getAll();
        q.onsuccess = () => res(q.result);
        q.onerror = () => rej(q.error);
      });
    } finally {
      db.close();
    }
  };
  const workouts = (await readDb('GymLabDB', 'workouts')) || [];
  const meta = (await readDb('GymLabDB', 'meta')) || [];
  const outboxA = (await readDb('GymLabDB__3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d', 'syncOutbox')) || [];
  const metaValue = (key) => {
    const row = meta.find((m) => m.key === key);
    return row ? row.value : null;
  };
  return {
    names,
    workouts: workouts.length,
    exercises: (await readDb('GymLabDB', 'exercises') || []).length,
    seedVersion: metaValue('seedVersion'),
    outboxA: outboxA.length,
    storage: {
      activeAccount: localStorage.getItem('gymlab.activeAccountId'),
      goals: localStorage.getItem('gymlab-goals'),
      equipment: localStorage.getItem('gymlab-equipment'),
      preload: sessionStorage.getItem('gymLab-preloadReload'),
      marker: localStorage.getItem('gymlab.resetInProgress'),
      session: localStorage.getItem('sb-ejemplo-auth-token'),
      validatedA: localStorage.getItem('gymlab.sessionValidated.3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'),
      carriedA: localStorage.getItem('gymlab.deviceMetaCarried.3f1c2b9a-7d4e-4a6b-9c1d-2e3f4a5b6c7d'),
      clock: localStorage.getItem('gymlab.sessionClockHighest'),
      debug: localStorage.getItem('gymlab.debug'),
      accountsUi: localStorage.getItem('gymlab.dev.accountsUi'),
      foreignKey: localStorage.getItem('otra-clave-ajena'),
    },
  };
}"""


def dismiss_overlays(page, timeout_ms=6000):
    deadline = timeout_ms
    while deadline > 0:
        dialog = page.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]')
        if dialog.count() == 0:
            return
        btn = dialog.first.locator("button").last
        if btn.count() > 0:
            btn.click(timeout=2000)
        else:
            page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        deadline -= 300


def run_reset_confirm(page, word="BORRAR"):
    page.locator("button", has_text="Resetear a estado de fábrica").first.click(timeout=5000)
    page.wait_for_selector('div[role="dialog"][aria-labelledby="reset-info-title"]', state="visible", timeout=5000)
    page.locator("button", has_text="Continuar sin backup").first.click(timeout=5000)
    page.wait_for_selector('div[role="alertdialog"]', state="visible", timeout=5000)
    page.fill("#reset-confirm-word", word)
    page.wait_for_timeout(150)
    page.locator('div[role="alertdialog"] button', has_text="Resetear todo").first.click(timeout=5000)


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        page = browser.new_page(viewport={"width": 375, "height": 812}, accept_downloads=True)
        pageerrors = []
        page.on("pageerror", lambda e: pageerrors.append(f"pageerror: {e}"))
        try:
            boot_app(page, "es")
            assert page.evaluate(SEED_ANON_JS) is True
            assert page.evaluate(
                SEED_DBS_JS,
                {
                    "idA": ID_A,
                    "idB": ID_B,
                    "dbA": DB_A,
                    "dbB": DB_B,
                    "backupA": BACKUP_A,
                    "backupB": BACKUP_B,
                },
            ) is True

            # S3 — sesión activa: bloquea sin borrar y avisa (no disponible).
            # La sesión se marca con la app ya abierta en la base anónima para no
            # hacer que el arranque abra la base de cuenta sembrada a mano.
            boot_app(page, "es")
            page.goto(f"{BASE}/ajustes", wait_until="networkidle")
            page.wait_for_timeout(600)
            dismiss_overlays(page)
            dismiss_achievement_modal(page, timeout_ms=2500, floor_ms=700)
            page.evaluate(
                """({ idA }) => {
                  localStorage.setItem('gymlab.activeAccountId', idA);
                  localStorage.setItem('gymlab.sessionValidated.' + idA, '2026-12-27T10:00:00.000Z');
                  localStorage.setItem('gymlab.deviceMetaCarried.' + idA, '1');
                  localStorage.setItem('sb-ejemplo-auth-token', JSON.stringify({ user: { id: idA } }));
                }""",
                {"idA": ID_A},
            )
            run_reset_confirm(page)
            page.wait_for_selector("text=Esa subida todavía no está disponible", timeout=5000)
            if page.url.rstrip("/") != f"{BASE}/ajustes":
                errors.append(f"S3: el reset bloqueado recargó la página ({page.url})")
            state = page.evaluate(STATE_JS)
            if state["outboxA"] != 1 or state["workouts"] != 1:
                errors.append(f"S3: el reset bloqueado borró datos ({state})")
            if state["storage"]["activeAccount"] != ID_A or state["storage"]["session"] is None:
                errors.append(f"S3: el reset bloqueado tocó la sesión ({state['storage']})")
            if not all(name in state["names"] for name in ("GymLabDB", DB_A, DB_B, "GymLabBackup", BACKUP_A, BACKUP_B)):
                errors.append(f"S3: faltan bases tras el bloqueo ({state['names']})")
            print("OK S3: sesión activa bloquea el reset sin borrar ni recargar", flush=True)

            # Cerrar el sheet bloqueado y quitar la sesión activa para S4.
            page.keyboard.press("Escape")
            page.wait_for_timeout(300)
            page.evaluate(
                """() => {
                  localStorage.removeItem('gymlab.activeAccountId');
                  localStorage.removeItem('sb-ejemplo-auth-token');
                }"""
            )

            # S4 — otra cuenta con datos sin subir: segunda confirmación y cancelar.
            run_reset_confirm(page)
            page.wait_for_selector('div[role="alertdialog"]:has-text("Datos sin subir de otra cuenta")', timeout=5000)
            other_text = page.locator('div[role="alertdialog"]').inner_text()
            if "Inicia sesión con esa cuenta" not in other_text or "Confirmar y borrar" not in other_text:
                errors.append(f"S4: falta copy o botón en la segunda confirmación ({other_text})")
            page.locator('div[role="alertdialog"] button', has_text="Cancelar").click(timeout=5000)
            page.wait_for_timeout(300)
            if page.locator('div[role="alertdialog"]').count() != 0:
                errors.append("S4: cancelar no cerró la segunda confirmación")
            state = page.evaluate(STATE_JS)
            if state["outboxA"] != 1 or state["workouts"] != 1 or state["storage"]["goals"] is None:
                errors.append(f"S4: cancelar borró datos ({state})")
            print("OK S4: pide segunda confirmación y cancelar conserva los datos")

            # S4/S1 — confirmar la segunda vez: borra todo lo local de GymLab.
            run_reset_confirm(page)
            page.wait_for_selector('div[role="alertdialog"]:has-text("Datos sin subir de otra cuenta")', timeout=5000)
            page.locator('div[role="alertdialog"] button', has_text="Confirmar y borrar").click(timeout=5000)
            page.wait_for_url(f"{BASE}/", timeout=15000)
            wait_for_app_ready(page, timeout_ms=45000)
            state = page.evaluate(STATE_JS)
            if state["storage"]["activeAccount"] is not None or state["storage"]["session"] is not None:
                errors.append(f"S1: quedó sesión tras el reset ({state['storage']})")
            if any(k in state["names"] for k in (DB_A, DB_B, "GymLabBackup", BACKUP_A, BACKUP_B)):
                errors.append(f"S1: quedaron bases/copias de cuentas tras el reset ({state['names']})")
            if "OtraAppDB" not in state["names"]:
                errors.append(f"S1: se borró una base ajena ({state['names']})")
            if state["workouts"] != 0 or state["seedVersion"] != SEED_VERSION:
                errors.append(f"S1: la base anónima no quedó limpia y re-sembrada ({state})")
            s = state["storage"]
            if any(s[k] is not None for k in ("goals", "equipment", "preload", "marker", "validatedA", "carriedA")):
                errors.append(f"S1: quedaron claves que el reset debía borrar ({s})")
            if s["clock"] != "2026-12-27T10:00:00.000Z" or s["debug"] != "1" or s["accountsUi"] != "0" or s["foreignKey"] != "sobrevive":
                errors.append(f"S1: faltan claves que debían sobrevivir ({s})")
            print("OK S1: borra bases y copias propias, limpia claves de cuenta y conserva las permitidas y la base ajena")

            # Wipe interrumpido: marcador presente al arrancar completa el borrado.
            assert page.evaluate(SEED_ANON_JS) is True
            assert page.evaluate(
                SEED_DBS_JS,
                {
                    "idA": ID_A,
                    "idB": ID_B,
                    "dbA": DB_A,
                    "dbB": DB_B,
                    "backupA": BACKUP_A,
                    "backupB": BACKUP_B,
                },
            ) is True
            page.evaluate(
                """({ idA }) => {
                  localStorage.setItem('gymlab.resetInProgress', '1');
                  localStorage.setItem('gymlab.activeAccountId', idA);
                  localStorage.setItem('gymlab.sessionValidated.' + idA, '2026-12-27T10:00:00.000Z');
                  localStorage.setItem('gymlab.deviceMetaCarried.' + idA, '1');
                  localStorage.setItem('sb-ejemplo-auth-token', JSON.stringify({ user: { id: idA } }));
                }""",
                {"idA": ID_A},
            )
            page.reload(wait_until="load")
            page.wait_for_function(
                "() => localStorage.getItem('gymlab.resetInProgress') === null",
                timeout=15000,
            )
            wait_for_app_ready(page, timeout_ms=45000)
            state = page.evaluate(STATE_JS)
            if any(k in state["names"] for k in (DB_A, DB_B, "GymLabBackup", BACKUP_A, BACKUP_B)):
                errors.append(f"Interrumpido: quedaron bases/copias tras recuperar ({state['names']})")
            if state["workouts"] != 0:
                errors.append(f"Interrumpido: la base anónima conservó datos ({state})")
            if "OtraAppDB" not in state["names"]:
                errors.append(f"Interrumpido: se borró una base ajena ({state['names']})")
            s = state["storage"]
            if s["marker"] is not None or s["activeAccount"] is not None or s["session"] is not None:
                errors.append(f"Interrumpido: no se limpió marcador/sesión ({s})")
            if s["validatedA"] is not None or s["carriedA"] is not None or s["goals"] is not None:
                errors.append(f"Interrumpido: quedaron claves de cuenta ({s})")
            if s["clock"] != "2026-12-27T10:00:00.000Z" or s["debug"] != "1" or s["accountsUi"] != "0" or s["foreignKey"] != "sobrevive":
                errors.append(f"Interrumpido: faltan claves que sobreviven ({s})")
            print("OK interrumpido: el arranque completa el wipe antes de sembrar")

            # T1b — cuenta dañada (no abre ni se deja borrar): el reset borra el resto y lo que
            # el usuario registra después sobrevive a todos los arranques siguientes.
            page.add_init_script(
                """(() => {
                  const damaged = () => localStorage.getItem('e2e.damaged');
                  for (const method of ['open', 'deleteDatabase']) {
                    const real = IDBFactory.prototype[method];
                    IDBFactory.prototype[method] = function (name, ...rest) {
                      if (name === damaged()) throw new Error('dañada');
                      return real.call(this, name, ...rest);
                    };
                  }
                })()"""
            )
            seed_ids = {"idA": ID_A, "idB": ID_B, "dbA": DB_A, "dbB": DB_B, "backupA": BACKUP_A, "backupB": BACKUP_B}
            assert page.evaluate(SEED_DBS_JS, seed_ids) is True
            boot_app(page, "es")  # el reset anterior devolvió el idioma por defecto
            page.evaluate("(name) => localStorage.setItem('e2e.damaged', name)", DB_A)
            page.goto(f"{BASE}/ajustes", wait_until="load")
            run_reset_confirm(page)
            page.wait_for_selector('div[role="alertdialog"]:has-text("Datos sin subir de otra cuenta")', timeout=5000)
            page.locator('div[role="alertdialog"] button', has_text="Confirmar y borrar").click(timeout=5000)
            page.wait_for_url(f"{BASE}/", timeout=20000)
            wait_for_app_ready(page, timeout_ms=45000)
            marker = page.evaluate("() => localStorage.getItem('gymlab.resetInProgress')")
            if marker != f'["{DB_A}"]':
                errors.append(f"Dañada: debía quedar pendiente solo la cuenta dañada ({marker})")
            write_new = """async () => {
              const db = await new Promise((res, rej) => {
                const r = indexedDB.open('GymLabDB'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
              });
              await new Promise((res, rej) => {
                const tx = db.transaction('meta', 'readwrite');
                tx.objectStore('meta').put({ key: 'e2e.nuevo', value: 'se-queda' });
                tx.oncomplete = res; tx.onerror = () => rej(tx.error);
              });
              db.close();
            }"""
            read_new = """async () => {
              const db = await new Promise((res, rej) => {
                const r = indexedDB.open('GymLabDB'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
              });
              const row = await new Promise((res) => {
                const q = db.transaction('meta').objectStore('meta').get('e2e.nuevo'); q.onsuccess = () => res(q.result);
              });
              db.close();
              return row ? row.value : null;
            }"""
            page.evaluate(write_new)
            for boot in (1, 2):
                page.reload(wait_until="load")
                wait_for_app_ready(page, timeout_ms=45000)
                if page.evaluate(read_new) != "se-queda":
                    errors.append(f"Dañada: el arranque {boot} borró datos nuevos")
            boot_app(page, "es")
            page.goto(f"{BASE}/ajustes", wait_until="load")
            page.wait_for_selector("text=Quedaron datos antiguos que no se pudieron borrar", timeout=10000)
            page.evaluate("() => localStorage.removeItem('e2e.damaged')")
            page.reload(wait_until="load")
            wait_for_app_ready(page, timeout_ms=45000)
            names = page.evaluate(NAMES_JS)
            if DB_A in names or page.evaluate("() => localStorage.getItem('gymlab.resetInProgress')") is not None:
                errors.append(f"Dañada: al recuperarse no se terminó de borrar ({names})")
            if page.evaluate(read_new) != "se-queda":
                errors.append("Dañada: terminar el borrado se llevó datos nuevos")
            print("OK dañada: solo queda pendiente la cuenta dañada y los datos nuevos sobreviven")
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
    print("ALL OK: F148.8 reset con cuentas (S1/S3/S4 y wipe interrumpido)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
