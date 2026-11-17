"""Verifica en el emulador que el mapa muscular pinta con DATOS reales.

Inyecta un entreno de pecho en IndexedDB (sin tocar lo que ya haya), recarga /cuerpo y
comprueba que el músculo entrenado cambia de color mientras los demás siguen en «sin datos».

Requiere: emulador con la app abierta y `adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>`.
"""
from playwright.sync_api import sync_playwright

CDP = "http://localhost:9222"

# Entreno de hoy con 8 series de press de pecho (pecho 1.0 + hombro 0.4 + tríceps 0.4).
SEED_WORKOUT = """async () => {
  const today = new Date();
  const localDate = today.toISOString().slice(0, 10);
  const nowIso = today.toISOString();

  const openDb = () => new Promise((res, rej) => {
    const r = indexedDB.open('GymLabDB');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const db = await openDb();
  const tx = db.transaction(['workouts', 'workoutSets'], 'readwrite');
  const workouts = tx.objectStore('workouts');
  const sets = tx.objectStore('workoutSets');

  const workoutId = 990001;
  workouts.put({
    id: workoutId,
    startedAt: nowIso,
    finishedAt: nowIso,
    routineId: null,
    routineDayId: null,
    localDate,
    notes: 'smoke mapa muscular',
    muscleSnapshot: { 1: { chest: 1, deltoids: 0.4, triceps: 0.4 } },
  });

  for (let i = 1; i <= 8; i += 1) {
    sets.put({
      id: 990000 + i,
      workoutId,
      exerciseId: 1,
      setNumber: i,
      weightKg: 60,
      reps: 8,
      completed: true,
      createdAt: nowIso,
    });
  }
  await new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
  });
  db.close();
  return workoutId;
}"""

CLEANUP = """async () => {
  const openDb = () => new Promise((res, rej) => {
    const r = indexedDB.open('GymLabDB');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const db = await openDb();
  const tx = db.transaction(['workouts', 'workoutSets'], 'readwrite');
  tx.objectStore('workouts').delete(990001);
  for (let i = 1; i <= 8; i += 1) tx.objectStore('workoutSets').delete(990000 + i);
  await new Promise((res) => { tx.oncomplete = () => res(); });
  db.close();
}"""


def classes_of(page, slug: str) -> str:
    return page.evaluate(
        "s => Array.from(document.querySelectorAll(`[data-muscle=\"${s}\"]`))"
        ".map(n => n.getAttribute('class')).join(' | ')",
        slug,
    )


def main():
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp(CDP)
        page = browser.contexts[0].pages[0]
        page.on("pageerror", lambda e: errors.append(str(e)))

        page.goto("https://localhost/cuerpo", wait_until="domcontentloaded")
        page.wait_for_timeout(1500)
        before = classes_of(page, "chest")
        print(f"antes  · chest: {before}")

        page.evaluate(SEED_WORKOUT)
        page.reload(wait_until="domcontentloaded")
        page.wait_for_timeout(2500)
        after = classes_of(page, "chest")
        others = classes_of(page, "calves")
        print(f"después · chest: {after}")
        print(f"después · calves: {others}")

        assert "fill-muted/10" not in after, "el pecho no se pintó con datos"
        assert "fill-muted/10" in others, "las pantorrillas deberían seguir sin datos"
        assert not errors, f"pageerror: {errors}"

        page.evaluate(CLEANUP)
        print("OK: el mapa pinta por músculo con datos reales · 0 pageerror")
        browser.close()


if __name__ == "__main__":
    main()
