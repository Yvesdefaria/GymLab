# Helpers compartidos de la prueba de navegador real del vínculo de datos (F150 U7 T3).
# Sin código de producción: siembra IndexedDB/localStorage de la base anónima, bloquea
# hosts remotos, sostiene respuestas RPC (sonda, push, pull) y lee el diario del vínculo.
import json
import re
import sys
import time
import urllib.parse
import uuid
from pathlib import Path

HERE = Path(__file__).resolve()
GYMLAB_APP = HERE.parents[2]
REPO_ROOT = HERE.parents[3]
sys.path.insert(0, str(HERE.parents[1]))  # tests/e2e
import os  # noqa: E402

os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", r"C:\Users\Yves De Faria\AppData\Local\ms-playwright")

from sincronizacion.test_sincronizacion_cuenta import (  # noqa: E402
    ALLOWED_HOSTS,
    BASE,
    BASE_PORT,
    MAILPIT,
    Reporter,
    log,
    mail_messages,
    port_free,
    read_stack_env,
    read_store,
    set_language,
    stack_up,
    start_dev_server,
    stop_dev_server,
    sync_snapshot,
    wait_for_mail_link,
    wait_http,
    wait_outbox_empty,
    wait_page,
)

SHOTS = Path(r"C:/Users/Yves De Faria/Desktop/design/gymlab-vincular-datos/capturas")

JS_SEED = r"""async ({ workouts, weightRows, meals, photos, wearableDays, routines, draftKeys, language }) => {
  const { db } = await import('/src/data/repositories/dexie/db.ts');
  await db.open();
  const uid = () => crypto.randomUUID();
  const now = Date.now();
  const local = (ms) => new Date(ms).toISOString().slice(0, 10);
  const data = { workouts: [], workoutSets: [], routines: [], routineDays: [], routineItems: [], bodyWeight: [], mealEntries: [], progressPhotos: [], wearableDays: [], profile: [], meta: [] };
  for (let i = 1; i <= workouts; i += 1) {
    const ms = now - i * 86400000; const iso = new Date(ms).toISOString();
    const u = uid();
    data.workouts.push({ id: i, uid: u, startedAt: iso, finishedAt: iso, routineId: null, routineDayId: null, localDate: local(ms), notes: '', updatedAt: iso });
    for (let s = 1; s <= 3; s += 1) data.workoutSets.push({ id: (i - 1) * 3 + s, workoutId: i, exerciseId: 1, setNumber: s, weightKg: 60 + s * 5, reps: 8, completed: true, createdAt: iso, uid: uid(), updatedAt: iso });
  }
  weightRows.forEach((row, i) => {
    data.bodyWeight.push({ id: i + 1, uid: uid(), localDate: row.localDate, weightKg: row.weightKg, createdAt: row.createdAt || row.updatedAt, updatedAt: row.updatedAt });
  });
  for (let i = 0; i < meals; i += 1) {
    const ms = now - Math.floor(i / 4) * 86400000; const iso = new Date(ms).toISOString();
    data.mealEntries.push({ id: i + 1, uid: uid(), localDate: local(ms), mealType: ['desayuno','almuerzo','cena','snack'][i % 4], items: [{ foodId: 1, foodKey: 'seed-1', grams: 100, kcal: 200, proteinG: 10, carbsG: 20, fatG: 5 }], createdAt: iso, updatedAt: iso });
  }
  for (let r = 0; r < (routines || 0); r += 1) {
    const rid = 10001 + r; const iso = new Date(now - r * 86400000).toISOString();
    data.routines.push({ id: rid, uid: uid(), slug: 'propia-' + rid, title: 'Propia ' + rid, objective: 'hipertrofia', level: 'principiante', description: '', daysCount: 1, isCustom: true, updatedAt: iso });
    data.routineDays.push({ id: rid, uid: uid(), routineId: rid, dayIndex: 1, name: 'Día 1', updatedAt: iso });
    data.routineItems.push({ id: rid, uid: uid(), routineDayId: rid, exerciseId: 1, targetSets: 3, targetReps: 8, restSec: 90, order: 1, updatedAt: iso });
  }
  const photoIso = new Date(now).toISOString();
  for (let p = 1; p <= photos; p += 1) {
    data.progressPhotos.push({ id: p, localDate: local(now - (p - 1) * 86400000), frontUri: 'data:image/png;base64,iVBORw0KGgo=', sideUri: null, backUri: null, createdAt: photoIso });
  }
  for (let i = 0; i < wearableDays; i += 1) {
    const ms = now - i * 86400000; const iso = new Date(ms).toISOString();
    data.wearableDays.push({ id: i + 1, localDate: local(ms), steps: 8000 + i, distanceKm: 5.5, calories: 2200, source: 'manual', syncedAt: iso, updatedAt: iso });
  }
  data.profile.push({ id: 1, uid: uid(), displayName: 'Yves', weeklyGoal: 5, updatedAt: new Date(now).toISOString() });
  data.meta.push(
    { key: 'profileName', value: '"Yves"', updatedAt: new Date(now).toISOString() },
    { key: 'stepsGoal', value: '10000', updatedAt: new Date(now).toISOString() },
    { key: 'onboardingDone', value: 'true' },
    { key: 'tourDone', value: 'true' },
    { key: 'tourPending', value: 'false' },
    { key: 'settings', value: JSON.stringify({ language, showSectionTips: false }) },
    { key: 'avatarUri', value: 'data:image/png;base64,AVATAR' },
  );
  // Escritura cruda: evita los hooks de sync (que estampan updatedAt «ahora» al crear)
  // para sembrar horas originales realistas.
  const idb = db.backendDB();
  await new Promise((resolve, reject) => {
    const stores = Object.keys(data);
    const tx = idb.transaction(stores, 'readwrite');
    for (const name of stores) {
      const store = tx.objectStore(name);
      for (const row of data[name]) store.put(row);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('seed-abort'));
  });
  for (const [k, v] of Object.entries(draftKeys || {})) localStorage.setItem(k, v);
  db.close();
  return true;
}"""

# Volcado normalizado de TODAS las tablas de usuario + claves de navegador. Sin id numérico;
# las FK se resuelven a uid/clave natural para poder comparar entre bases y teléfonos.
JS_DUMP = r"""async ({ dbName }) => {
  const userLocal = {};
  for (let i = 0; i < localStorage.length; i += 1) {
    const k = localStorage.key(i);
    if (!k) continue;
    if (k.startsWith('sb-') || k === 'gymlab.dev.accountsUi' || k === 'gymlab.sessionClockHighest' || k === 'gymlab.legacyPopupsSeen' || k === 'gymlab.legacyGraceFirstFailure' || k.startsWith('gymlab.deviceMetaCarried.') || k.startsWith('gymlab.sessionValidated.') || k === 'gymlab.activeAccountId' || k === 'gymlab.legacyLinked') continue;
    userLocal[k] = localStorage.getItem(k);
  }
  const infos = await indexedDB.databases();
  if (!infos.some((d) => d.name === dbName)) return { exists: false, tables: {}, counts: {}, local: userLocal };
  const db = await new Promise((res, rej) => { const r = indexedDB.open(dbName); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  try {
    const names = Array.from(db.objectStoreNames);
    const all = {};
    for (const name of names) {
      all[name] = await new Promise((res, rej) => { const q = db.transaction(name, 'readonly').objectStore(name).getAll(); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
    }
    const map = (rows, key) => new Map((rows || []).map((r) => [r[key], r]));
    const workoutBy = map(all.workouts, 'id');
    const routineBy = map(all.routines, 'id');
    const dayBy = map(all.routineDays, 'id');
    const customRoutines = (all.routines || []).filter((r) => typeof r.id === 'number' && r.id >= 10000);
    const customRoutineIds = new Set(customRoutines.map((r) => r.id));
    const customDays = (all.routineDays || []).filter((d) => customRoutineIds.has(d.routineId));
    const customDayIds = new Set(customDays.map((d) => d.id));
    const canon = (value) => {
      if (Array.isArray(value)) return value.map(canon);
      if (value && typeof value === 'object') {
        const out = {};
        for (const k of Object.keys(value).sort()) if (value[k] !== undefined) out[k] = canon(value[k]);
        return out;
      }
      return value;
    };
    const rowsFor = (name) => {
      const rows = all[name] || [];
      if (name === 'routines') return customRoutines;
      if (name === 'routineDays') return customDays;
      if (name === 'routineItems') return rows.filter((r) => customDayIds.has(r.routineDayId));
      if (name === 'meta') return rows.filter((r) => r && !['seedVersion','accountCohort','settings','theme','palette','tourDone','tourPending','sectionTipsSeen','legacyPopupsSeen','notificationLastChecked','healthLastSyncAt','healthBackgroundPrompt','healthPermissionAskedAt','wearableConnected','wearableLastSyncAt','wearableLastSyncByType','exerciseRecents','migrationV23Dropped','migrationV23Unresolved','unlockedAchievements','achievementCounts','collectibles','achievementClaimsActivatedAt','achievementCumulativeBase','achievementPolicyActivation','achievementPrBase'].includes(r.key));
      return rows;
    };
    const tablesOut = {};
    const counts = {};
    const tableNames = ['workouts','workoutSets','routines','routineDays','routineItems','bodyWeight','bodyMeasurements','skinfolds','dailySteps','sessionJournals','benchmarkResults','foods','mealEntries','supplements','progressPhotos','workoutTemplates','periodizationPlans','achievementClaims','wearableDays','wearableSessions','workoutHeartRates','exerciseNotes','profile','activeProgram','meta'];
    for (const name of tableNames) {
      const rows = rowsFor(name);
      counts[name] = rows.length;
      const out = rows.map((row) => {
        const copy = { ...row };
        delete copy.id;
        if (name === 'workoutSets') copy.workoutUid = workoutBy.get(row.workoutId)?.uid ?? null;
        if (name === 'routineDays') copy.routineUid = routineBy.get(row.routineId)?.uid ?? null;
        if (name === 'routineItems') copy.dayUid = dayBy.get(row.routineDayId)?.uid ?? null;
        if (name === 'sessionJournals') copy.workoutUid = workoutBy.get(row.workoutId)?.uid ?? null;
        if (name === 'workoutHeartRates') copy.workoutUid = workoutBy.get(row.workoutId)?.uid ?? null;
        if (name === 'mealEntries' && Array.isArray(copy.items)) copy.items = copy.items.map((it) => { const c = { ...it }; delete c.foodId; return c; });
        // La unión normaliza identidad/hora de las fotos (sin uid/updatedAt propios en el modelo).
        if (name === 'progressPhotos') { delete copy.uid; delete copy.updatedAt; }
        // meta se compara por clave/valor (la unión normaliza updatedAt ausente).
        if (name === 'meta') { delete copy.updatedAt; delete copy.createdAt; }
        for (const k of ['routineId','routineDayId','workoutId','exerciseId','foodId']) delete copy[k];
        return JSON.stringify(canon(copy));
      });
      tablesOut[name] = out.sort();
    }
    return { exists: true, tables: tablesOut, counts, local: userLocal };
  } finally { db.close(); }
}"""

JS_JOURNAL_GET = r"""async ({ accountId }) => {
  const infos = await indexedDB.databases();
  if (!infos.some((d) => d.name === 'GymLabLinkJournal')) return null;
  const db = await new Promise((res, rej) => { const r = indexedDB.open('GymLabLinkJournal'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  try {
    return await new Promise((res, rej) => { const q = db.transaction('journal', 'readonly').objectStore('journal').get(accountId); q.onsuccess = () => res(q.result || null); q.onerror = () => rej(q.error); });
  } finally { db.close(); }
}"""

JS_JOURNAL_PUT = r"""async ({ accountId, journal }) => {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('GymLabLinkJournal', 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('journal')) r.result.createObjectStore('journal', { keyPath: 'accountId' }); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
  try {
    await new Promise((res, rej) => { const tx = db.transaction('journal', 'readwrite'); tx.objectStore('journal').put({ ...journal, accountId: accountId.toLowerCase() }); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
  } finally { db.close(); }
  return true;
}"""

JS_JOURNAL_DELETE = r"""async () => {
  await new Promise((res) => { const r = indexedDB.deleteDatabase('GymLabLinkJournal'); r.onsuccess = () => res(); r.onerror = () => res(); r.onblocked = () => res(); });
  return true;
}"""

BLANK_HTML = "<!doctype html><html><head><meta charset='utf-8'><title>blank</title></head><body>blank</body></html>"


def new_email(prefix="link-e2e"):
    return f"{prefix}-{uuid.uuid4().hex[:10]}@example.com"


JS_EDIT_WEIGHT = """async ({ localDate, weightKg }) => {
  const { bodyWeightRepo } = await import('/src/data/repositories/dexie/bodyWeightRepo.ts');
  await bodyWeightRepo.upsert({ localDate, weightKg });
  return true;
}"""


def add_weight_via_repo(page, local_date, weight_kg):
    """Edición real con el repositorio de la app (hooks de captura incluidos)."""
    return page.evaluate(JS_EDIT_WEIGHT, {"localDate": local_date, "weightKg": weight_kg})


def journal_list(page):
    try:
        return page.evaluate("""async () => {
          const infos = await indexedDB.databases();
          if (!infos.some((d) => d.name === 'GymLabLinkJournal')) return [];
          const db = await new Promise((res, rej) => { const r = indexedDB.open('GymLabLinkJournal'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
          try { return await new Promise((res, rej) => { const q = db.transaction('journal', 'readonly').objectStore('journal').getAll(); q.onsuccess = () => res(q.result || []); q.onerror = () => rej(q.error); }); } finally { db.close(); }
        }""") or []
    except Exception:
        return []


def wait_link_finished(page, account_id, timeout_s=60):
    db_name = f"GymLabDB__{account_id}"
    wait_until(lambda: (journal_get(page, account_id) or {}).get("phase") == "done", timeout_s=timeout_s, label="journal done")
    wait_until(lambda: ((sync_snapshot(page, db_name).get("state") or {}).get("bootstrap") or {}).get("done") is True, timeout_s=45, label="bootstrap done")
    wait_until(
        lambda: not [r for r in sync_snapshot(page, db_name)["outbox"] if r.get("bootstrap") and r.get("status") in ("pending", "failed")],
        timeout_s=30,
        label="bootstrap outbox vacía",
    )
    return db_name


def make_device(pw, browser, label, persistent_dir=None, probe="pass", push="pass", pull="pass"):
    """Crea un dispositivo (contexto normal o perfil persistente) con bloqueo de hosts remotos."""
    js = "try{localStorage.setItem('gymlab.dev.accountsUi','1')}catch(e){}"
    if persistent_dir:
        ctx = pw.chromium.launch_persistent_context(
            persistent_dir,
            headless=True,
            viewport={"width": 390, "height": 844},
        )
    else:
        ctx = browser.new_context(viewport={"width": 390, "height": 844})
    ctx.add_init_script(js)
    state = {
        "probe": probe,
        "push": push,
        "pull": pull,
        "rpcs": [],
        "blocked": [],
        "held": {"probe": [], "push": [], "pull": []},
        "errors": [],
    }

    def handler(route):
        req = route.request
        url = req.url
        try:
            host = urllib.parse.urlparse(url).hostname or ""
        except Exception:
            host = ""
        if url.startswith(("data:", "blob:", "about:")) or host in ALLOWED_HOSTS:
            kind = None
            if "/rest/v1/sync_records" in url and req.method == "GET":
                kind = "probe"
            elif "/rest/v1/rpc/sync_push" in url:
                kind = "push"
            elif "/rest/v1/rpc/sync_pull" in url:
                kind = "pull"
            if kind:
                state["rpcs"].append(url)
                mode = state[kind]
                if mode == "hold":
                    state["held"][kind].append(route)
                    return
                if mode == "abort":
                    route.abort("failed")
                    return
                if mode == "fail503":
                    route.fulfill(status=503, content_type="application/json", body='{"message":"unavailable"}')
                    return
            route.continue_()
        else:
            state["blocked"].append(url)
            route.abort()

    ctx.route("**/*", handler)
    # En un perfil persistente, Chromium ya abre una pestaña (la restaurada): se usa esa
    # y no una nueva en blanco, que no tiene la app cargada.
    page = (ctx.pages[0] if ctx.pages else ctx.new_page()) if persistent_dir else ctx.new_page()
    page.on("pageerror", lambda e: state["errors"].append(str(e)))
    page.on("console", lambda m: state.setdefault("console", []).append(f"{m.type}: {m.text}"[:300]))
    return {"ctx": ctx, "page": page, "state": state, "label": label}


def release_held(device, kind, count=None):
    held = device["state"]["held"][kind]
    take = len(held) if count is None else min(count, len(held))
    routes = held[:take]
    del held[:take]
    for route in routes:
        try:
            route.continue_()
        except Exception:
            pass
    return len(routes)


def blank_page(ctx):
    """Página del mismo origen que no arranca la app: lee/escribe el diario y localStorage."""
    page = ctx.new_page()
    page.route("**/__blank__*", lambda route: route.fulfill(status=200, content_type="text/html", body=BLANK_HTML))
    page.goto(BASE + "/__blank__", wait_until="domcontentloaded")
    return page


def journal_get(page, account_id):
    try:
        return page.evaluate(JS_JOURNAL_GET, {"accountId": account_id})
    except Exception:
        return None


def journal_put(page, account_id, journal):
    return page.evaluate(JS_JOURNAL_PUT, {"accountId": account_id, "journal": journal})


def dump(page, db_name):
    return page.evaluate(JS_DUMP, {"dbName": db_name})


def dump_hang(page, dev, acct, db_name, label):
    """Evidencia al colgarse: diario, syncState, cola, programador, controlador y consola."""
    journal = journal_get(page, acct) or {}
    state_rows = read_store(page, db_name, "syncState")
    state = next((r for r in state_rows if r.get("key") == "state"), None)
    lock = next((r for r in state_rows if r.get("key") == "lock"), None)
    progress = next((r.get("bootstrapProgress") for r in state_rows if r.get("key") == "bootstrapProgress"), None)
    outbox = read_store(page, db_name, "syncOutbox")
    by_status = {}
    boot_by = {}
    for row in outbox:
        st = str(row.get("status"))
        by_status[st] = by_status.get(st, 0) + 1
        if row.get("bootstrap"):
            k = f"{st}:next={row.get('nextAttemptAt')}:att={row.get('attempts')}"
            boot_by[k] = boot_by.get(k, 0) + 1
    try:
        diag = page.evaluate("""async () => {
          const sb = await import('/src/data/sync/statusBus.ts');
          const dbg = globalThis.__gymlabSyncSchedulerDebug ? globalThis.__gymlabSyncSchedulerDebug() : null;
          return {
            controller: sb.getSyncControllerSnapshot(),
            scheduler: dbg,
            syncNowCalls: globalThis.__gymlabSyncNowCalls || [],
            active: localStorage.getItem('gymlab.activeAccountId'),
            vis: document.visibilityState,
            online: navigator.onLine,
          };
        }""")
    except Exception as exc:
        diag = {"error": str(exc)}
    log(
        f"DIAG {label}: clock={page.evaluate('() => Date.now()')} "
        f"journal={json.dumps({k: journal.get(k) for k in ('phase', 'decision', 'attemptId', 'retryAt', 'retryCount', 'errorCode', 'upload', 'linkedAt', 'emptiedAt')}, ensure_ascii=False, sort_keys=True)} "
        f"state={json.dumps(state, ensure_ascii=False, sort_keys=True)} "
        f"lock={json.dumps(lock, ensure_ascii=False, sort_keys=True)} "
        f"progress={json.dumps(progress, ensure_ascii=False, sort_keys=True)} "
        f"outbox={len(outbox)} by_status={json.dumps(by_status, sort_keys=True)} "
        f"bootstrap={json.dumps(boot_by, sort_keys=True, default=str)} "
        f"diag={json.dumps(diag, ensure_ascii=False, default=str)[:2500]} "
        f"held={json.dumps({k: len(v) for k, v in dev['state'].get('held', {}).items()})} "
        f"rpcs={len(dev['state'].get('rpcs', []))} "
        f"console={json.dumps(dev['state'].get('console', [])[-20:], ensure_ascii=False)[:1500]} "
        f"status={status_text(page)!r}"
    )


def dialogs(page):
    return page.locator('[role="dialog"], [role="alertdialog"]')


def sheet_title(page):
    loc = page.locator('[role="dialog"]')
    if loc.count() == 0:
        return ""
    h2 = loc.first.locator('h2').first
    try:
        return h2.inner_text(timeout=1000) if h2.count() > 0 else ""
    except Exception:
        return ""


def sheet_text(page):
    loc = page.locator('[role="dialog"]')
    if loc.count() == 0:
        return ""
    try:
        return re.sub(r"\s+", " ", loc.first.inner_text()).strip()
    except Exception:
        return ""

ONBOARDING_DIALOG = '[role="dialog"][aria-label="Configuración inicial"], [role="dialog"][aria-label="Initial setup"]'


def assert_no_onboarding(page, label=""):
    """F150 L6: la bienvenida de usuario nuevo nunca puede verse detrás de la hoja
    ni durante la primera descarga."""
    count = page.locator(ONBOARDING_DIALOG).count()
    body = page.inner_text("body")
    bad_step = "Paso 1 de 7" in body or "Step 1 of 7" in body
    assert count == 0 and not bad_step, f"onboarding visible ({label}): dialogs={count} paso={bad_step}"


def behind_sheet_kind(page):
    """Qué se ve detrás de la hoja: la pantalla neutra del vínculo o los datos propios."""
    if page.locator('[data-testid="legacy-link-cover"]').count() > 0:
        return "neutral"
    if page.get_by_text("Yves", exact=True).count() > 0:
        return "own"
    return "other"


def assert_behind_sheet(page, expected, label=""):
    """F150 L6: sin onboarding detrás de la hoja; datos propios o pantalla neutra."""
    assert_no_onboarding(page, label)
    kind = behind_sheet_kind(page)
    if expected == "neutral":
        assert kind == "neutral", f"detrás de la hoja se esperaba pantalla neutra ({label}), hay {kind!r}"
    elif expected == "own":
        assert kind == "own", f"detrás de la hoja se esperaban los datos propios ({label}), hay {kind!r}"
    else:
        assert kind in ("neutral", "own"), f"detrás de la hoja hay {kind!r} ({label})"


def wait_sheet(page, needles, timeout_s=35):
    if isinstance(needles, str):
        needles = (needles,)
    deadline = time.time() + timeout_s
    last = ""
    while time.time() < deadline:
        try:
            modal = page.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]')
            if modal.count() > 0:
                try:
                    modal.first.get_by_role("button").last.click(timeout=800)
                except Exception:
                    pass
                page.wait_for_timeout(120)
                continue
            last = sheet_text(page)
            if any(n in last for n in needles):
                return last
        except Exception:
            pass
        page.wait_for_timeout(150)
    raise AssertionError(f"hoja no apareció con {needles!r}; última: {last!r}; url={page.url} body={page.inner_text('body')[:240]!r}")


def seed(device, workouts=0, weight_rows=None, meals=0, photos=0, wearable_days=0, routines=2, drafts=None, language="es"):
    page = device["page"]
    payload = {
        "workouts": workouts,
        "weightRows": weight_rows or [],
        "meals": meals,
        "photos": photos,
        "wearableDays": wearable_days,
        "routines": routines,
        "draftKeys": drafts or {},
        "language": language,
    }
    last = None
    for _ in range(4):
        page.goto(BASE + "/", wait_until="domcontentloaded", timeout=240000)
        page.wait_for_timeout(700)
        try:
            page.evaluate(JS_SEED, payload)
            break
        except Exception as exc:
            last = exc
            page.wait_for_timeout(500)
    else:
        raise last if last else RuntimeError("seed falló")
    page.goto(BASE + "/", wait_until="domcontentloaded", timeout=240000)
    wait_page(page, "GymLabDB", timeout_ms=240000)
    page.wait_for_timeout(400)
    # Un usuario real ya tiene sus logros evaluados: se deja que la app evalúe y se
    # cierran las celebraciones del historial sembrado para que no tapen la hoja.
    quiet = 0
    for _ in range(16):
        modal = page.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]')
        if modal.count() > 0:
            quiet = 0
            try:
                modal.first.get_by_role("button").last.click(timeout=1500)
            except Exception:
                pass
        else:
            quiet += 1
            if quiet >= 4:
                break
        page.wait_for_timeout(350)
    dismiss_blocking_dialogs(page)


def seed_settings_only(device, language="es"):
    """Teléfono nuevo sin datos: solo la preferencia de idioma (clave de dispositivo que
    se traslada a la cuenta nueva al arrancar, sin contar como dato del usuario)."""
    page = device["page"]
    page.goto(BASE + "/", wait_until="domcontentloaded", timeout=90000)
    page.wait_for_timeout(500)
    page.evaluate(
        """async ({ language }) => {
          const { db } = await import('/src/data/repositories/dexie/db.ts');
          await db.open();
          await db.table('meta').put({ key: 'settings', value: JSON.stringify({ language, showSectionTips: false }) });
          db.close();
          return true;
        }""",
        {"language": language},
    )
    page.goto(BASE + "/", wait_until="domcontentloaded", timeout=90000)
    page.wait_for_timeout(400)


def dismiss_achievements(page, clicks=6):
    """Cierra la celebración de logros si aparece (no forma parte de la hoja del vínculo)."""
    for _ in range(clicks):
        modal = page.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]')
        if modal.count() == 0:
            return
        try:
            modal.first.get_by_role("button").last.click(timeout=1500)
        except Exception:
            pass
        page.wait_for_timeout(300)


def dismiss_blocking_dialogs(page, rounds=8):
    """Cierra avisos previos al login (novedades legacy, logros sembrados, onboarding):
    solo se usa en pantallas sin la hoja del vínculo."""
    for _ in range(rounds):
        dlg = page.locator('[role="dialog"], [role="alertdialog"]')
        if dlg.count() == 0:
            return
        clicked = False
        first = dlg.first
        for pat in (r"(Genial|Got it|Ya entreno aquí|I already train here|Ahora no|Not now|Recordármelo más tarde|Remind me later|Omitir|Skip|Cerrar|Close|Entendido|OK)",):
            b = first.get_by_role("button", name=re.compile(pat, re.I))
            if b.count() > 0 and not b.first.is_disabled():
                try:
                    b.first.click(timeout=1500)
                    clicked = True
                    break
                except Exception:
                    pass
        if not clicked:
            btns = first.get_by_role("button")
            for j in range(btns.count() - 1, -1, -1):
                if btns.nth(j).is_enabled():
                    try:
                        btns.nth(j).click(timeout=1500)
                        clicked = True
                        break
                    except Exception:
                        pass
        if not clicked:
            return
        page.wait_for_timeout(250)


def login_send_link(page, email, is_new, seeded_anon):
    start = f"{BASE}/cuenta/iniciar-sesion" if seeded_anon else f"{BASE}/"
    page.goto(start, wait_until="domcontentloaded", timeout=90000)
    page.wait_for_selector('input[type="email"]', timeout=90000)
    dismiss_blocking_dialogs(page)
    page.fill('input[type="email"]', email)
    before = {m.get("ID") for m in mail_messages()}
    page.locator('form button[type="submit"]').click()
    if is_new:
        confirm = page.get_by_role("button", name=re.compile(r"(create account and send link|crear cuenta y enviar enlace)", re.I))
        try:
            confirm.wait_for(state="visible", timeout=6000)
            confirm.click()
        except Exception:
            # La cuenta ya existía: el enlace se envió sin pedir confirmación.
            pass
    page.wait_for_selector('input[autocomplete="one-time-code"]', timeout=25000)
    return wait_for_mail_link(email, before)


def login(page, email, is_new, seeded_anon):
    link = login_send_link(page, email, is_new, seeded_anon)
    page.goto(link, wait_until="domcontentloaded", timeout=90000)
    return link


def wait_account(page, timeout_s=60):
    deadline = time.time() + timeout_s
    acct = None
    while time.time() < deadline:
        try:
            acct = page.evaluate("() => localStorage.getItem('gymlab.activeAccountId')")
        except Exception:
            acct = None
        if acct and re.match(r"^[0-9a-f-]{36}$", acct):
            return acct
        page.wait_for_timeout(200)
    raise AssertionError(f"no se estableció la cuenta activa; url={page.url} body={page.inner_text('body')[:200]!r}")


def open_mas_via_tab(page):
    """Navega a Más por la barra inferior (SPA, sin recargar): no mata un ciclo en vuelo."""
    nav = page.get_by_role("navigation")
    link = nav.get_by_role("link", name=re.compile(r"^(Más|More)$")).first
    link.click(timeout=15000)
    page.wait_for_selector('[data-testid="sync-status-line"]', timeout=20000)
    page.wait_for_timeout(300)


def after_link_reload(page):
    """Tras elegir en la hoja la app recarga en /mas; espera cuenta y base listas."""
    acct = wait_account(page, timeout_s=60)
    db_name = f"GymLabDB__{acct}"
    page.wait_for_url("**/mas**", timeout=30000)
    wait_page(page, db_name, timeout_ms=120000)
    page.wait_for_timeout(300)
    return acct, db_name


def goto_mas(page, db_name):
    page.goto(f"{BASE}/mas", wait_until="domcontentloaded")
    wait_page(page, db_name, timeout_ms=90000)
    page.wait_for_timeout(400)


def status_text(page):
    loc = page.locator('[data-testid="sync-status-line"]')
    if loc.count() == 0:
        return ""
    try:
        return re.sub(r"\s+", " ", loc.first.inner_text()).strip()
    except Exception:
        return ""


def wait_status(page, needle, timeout_s=30, db_name=None):
    deadline = time.time() + timeout_s
    last = ""
    while time.time() < deadline:
        try:
            last = status_text(page)
            if needle in last:
                return last
        except Exception:
            pass
        page.wait_for_timeout(200)
    raise AssertionError(f"estado no contiene {needle!r}; último: {last!r}; body={page.inner_text('body')[:240]!r}")


def wait_held(page, dev, kind, timeout_s=45, label=None, ready=None):
    """Espera una petición retenida por la ruta. Cada vuelta bombea Playwright
    (`page.wait_for_timeout`): con `time.sleep` a secas el manejador de la ruta no se
    despacha y la petición retenida nunca aparece en `dev["state"]["held"]`."""
    def check():
        page.wait_for_timeout(50)
        if not dev["state"]["held"][kind]:
            return False
        if ready is None:
            return True
        return bool(ready())

    return wait_until(check, timeout_s=timeout_s, interval=0.01, label=label or f"{kind} retenido")


def wait_until(fn, timeout_s=30, interval=0.2, label="condición"):
    deadline = time.time() + timeout_s
    last_exc = None
    while time.time() < deadline:
        try:
            value = fn()
            if value:
                return value
        except Exception as exc:
            last_exc = exc
        time.sleep(interval)
    raise AssertionError(f"no se cumplió {label} en {timeout_s}s" + (f" ({last_exc})" if last_exc else ""))


def set_meta_language(page, db_name, lang):
    page.evaluate(
        """async ({ dbName, lang }) => {
          const db = await new Promise((res, rej) => { const r = indexedDB.open(dbName); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
          try {
            await new Promise((res, rej) => {
              const tx = db.transaction('meta', 'readwrite'); const st = tx.objectStore('meta'); const g = st.get('settings');
              g.onsuccess = () => { let cur = {}; try { cur = JSON.parse(g.result?.value ?? '{}') || {}; } catch (e) { cur = {}; } st.put({ key: 'settings', value: JSON.stringify({ ...cur, language: lang, showSectionTips: false }) }); };
              tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
            });
          } finally { db.close(); }
          return true;
        }""",
        {"dbName": db_name, "lang": lang},
    )


def switch_language(page, db_name, lang):
    set_meta_language(page, db_name, lang)
    page.reload(wait_until="domcontentloaded")
    wait_page(page, db_name, timeout_ms=90000)
    page.wait_for_timeout(400)


def put_meta(page, db_name, rows):
    """Escribe filas de meta directamente en la base (p. ej. apagar el onboarding en un
    teléfono nuevo de prueba sin recargar la app, para no matar la descarga en vuelo)."""
    page.evaluate(
        """async ({ dbName, rows }) => {
          const db = await new Promise((res, rej) => { const r = indexedDB.open(dbName); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
          try {
            await new Promise((res, rej) => {
              const tx = db.transaction('meta', 'readwrite'); const st = tx.objectStore('meta');
              for (const row of rows) st.put(row);
              tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
            });
          } finally { db.close(); }
          return true;
        }""",
        {"dbName": db_name, "rows": rows},
    )


def dismiss_onboarding(page, db_name):
    """Marca onboarding/tour hechos en un teléfono nuevo de prueba (sin recargar)."""
    put_meta(page, db_name, [
        {"key": "onboardingDone", "value": "true"},
        {"key": "tourDone", "value": "true"},
        {"key": "tourPending", "value": "false"},
    ])
    page.wait_for_timeout(500)
    # El asistente de configuración inicial se cierra por su salida del primer paso.
    wizard = page.locator('[role="dialog"][aria-label="Configuración inicial"], [role="dialog"][aria-label="Initial setup"]')
    if wizard.count() > 0:
        skip = wizard.first.get_by_role("button", name=re.compile(r"(Ya entreno aquí|I already train here)", re.I))
        if skip.count() > 0:
            try:
                skip.first.click(timeout=4000)
                page.wait_for_timeout(500)
            except Exception:
                pass


def compare_tables(a, b, exclude=()):
    """Lista de tablas cuyo volcado normalizado difiere."""
    bad = []
    for name in sorted(set(a["tables"]) | set(b["tables"])):
        if name in exclude:
            continue
        if a["tables"].get(name, []) != b["tables"].get(name, []):
            bad.append(name)
    return bad


def download_link_copy(page):
    """Abre Ajustes › Datos y descarga la copia previa al vínculo. Devuelve (path, json)."""
    import tempfile
    page.goto(f"{BASE}/ajustes", wait_until="domcontentloaded")
    page.wait_for_timeout(800)
    page.get_by_role("button", name=re.compile(r"(Backup y restauración|Backup and restore|Backup)", re.I)).first.click(timeout=10000)
    page.wait_for_timeout(600)
    with page.expect_download(timeout=15000) as dl:
        page.get_by_role("button", name=re.compile(r"(Descargar|Download)")).last.click()
    download = dl.value
    dest = Path(tempfile.mkdtemp(prefix="gymlab-link-copy-")) / "copia.json"
    download.save_as(str(dest))
    return dest, json.loads(dest.read_text(encoding="utf-8"))
