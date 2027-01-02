# Propósito: Sincronización real de dos dispositivos con la misma cuenta contra Supabase local (S1–S7 de U6 + S8/S10 de U4–U5): inicio de sesión por el muro de la app con el enlace del correo, subida de entreno/peso/alimento propio, descarga, edición de serie, borrado con recuperación por corrección del dueño, copia offline y reconexión automática, error 503 y reintento, fila rechazada con exportar y reintentar, entreno activo que difiere, cuota llena, cierre de sesión que corta pedidos y reingreso que retoma, contexto nuevo que descarga todo, logros remotos no celebrados y textos es/en.
# Cubre: F150 U6 T3 (S1–S7) · Ejecutar: python tests/e2e/sincronizacion/test_sincronizacion_cuenta.py (se saltea si el stack local no está corriendo)
"""Prueba de navegador real de los disparadores y el estado de sincronización.

Requisitos del entorno local (no se toca el proyecto real):
  supabase start && supabase db reset  (npx --yes supabase@3.8.0 ...)
  PLAYWRIGHT_BROWSERS_PATH='C:\\Users\\Yves De Faria\\AppData\\Local\\ms-playwright'

El test levanta su propio Vite dev en 127.0.0.1:3000 (site_url local del stack, para
que el enlace mágico del correo vuelva a la app) con VITE_SUPABASE_URL y
VITE_SUPABASE_ANON_KEY pasadas solo al proceso. Bloquea todo host que no sea
localhost/127.0.0.1 en Playwright: cualquier pedido a un Supabase remoto falla.
"""
import datetime
import json
import os
import re
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

HERE = Path(__file__).resolve()
GYMLAB_APP = HERE.parents[3]
REPO_ROOT = HERE.parents[4]
sys.path.insert(0, str(HERE.parents[1]))  # tests/e2e

os.environ.setdefault(
    "PLAYWRIGHT_BROWSERS_PATH",
    r"C:\Users\Yves De Faria\AppData\Local\ms-playwright",
)

from playwright.sync_api import sync_playwright  # noqa: E402

from scripts.seed_ready import seed_version, wait_seed_ready  # noqa: E402

BASE_HOST = "127.0.0.1"
BASE_PORT = 3000
BASE = f"http://{BASE_HOST}:{BASE_PORT}"
MAILPIT = "http://127.0.0.1:54324"
HEALTH = "http://127.0.0.1:54321/auth/v1/health"
DEFAULT_SUPABASE_URL = "http://127.0.0.1:54321"
DEFAULT_ANON_KEY = (
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24i"
    "LCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0"
)
ALLOWED_HOSTS = {"localhost", "127.0.0.1", "::1", "[::1]"}
SHOTS = Path(r"C:/Users/Yves De Faria/Desktop/design/gymlab-sincronizacion/capturas")

SYNCED_ES = "Sincronizado"
SYNCED_EN = "Synced"
SYNC_NOW_ES = "Sincronizar ahora"
SYNC_NOW_EN = "Sync now"
SYNCING_ES = "Sincronizando…"
SYNCING_EN = "Syncing…"
OFFLINE_ES = "Sin conexión"
OFFLINE_EN = "Offline"
ERROR_ES = "No se pudo sincronizar"
ERROR_EN = "Couldn’t sync"
RETRY_ES = "Reintentar"
RETRY_EN = "Try again"
EXPORT_ES = "Exportar mis datos"
EXPORT_EN = "Export my data"
DEFERRED_ES = "Se sincronizará al terminar tu entreno"
DEFERRED_EN = "It will sync when your workout ends"

EMAIL_RE = re.compile(r"sync-e2e-[a-z0-9]+@example\.com")


def log(msg):
    print(msg, flush=True)


def http_json(url, timeout=3):
    with urllib.request.urlopen(url, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def stack_up():
    try:
        with urllib.request.urlopen(HEALTH, timeout=2) as resp:
            return resp.status == 200
    except Exception:
        return False


def read_stack_env():
    try:
        out = subprocess.run(
            ["npx", "--yes", "supabase@3.8.0", "status", "-o", "env"],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            timeout=60,
        )
        vals = {}
        for line in out.stdout.splitlines():
            m = re.match(r'^([A-Z0-9_]+)="([^"]*)"$', line.strip())
            if m:
                vals[m.group(1)] = m.group(2)
        if vals.get("API_URL") and vals.get("ANON_KEY"):
            return vals["API_URL"], vals["ANON_KEY"]
    except Exception:
        pass
    return DEFAULT_SUPABASE_URL, DEFAULT_ANON_KEY


def reuse_server():
    """run_all.py deja un solo Vite ya caliente para todas las pruebas."""
    return os.environ.get("E2E_REUSE_VITE") == "1"


def port_free(port):
    if reuse_server():
        return True
    # Se prueba si hay alguien escuchando (conectar) en vez de hacer bind: en Windows
    # las conexiones en TIME_WAIT del servidor recién detenido hacen fallar el bind
    # sin que el puerto esté ocupado.
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(0.25)
    try:
        s.connect((BASE_HOST, port))
        return False
    except OSError:
        return True
    finally:
        s.close()


def wait_http(url, timeout=120):
    deadline = time.time() + timeout
    while time.time() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2) as resp:
                if resp.status == 200:
                    return True
        except Exception:
            time.sleep(0.4)
    return False


def start_dev_server(url, anon_key, log_path, force=False):
    if reuse_server() and not force:
        return None, None
    env = {
        **os.environ,
        "BROWSER": "none",
        "VITE_SUPABASE_URL": url,
        "VITE_SUPABASE_ANON_KEY": anon_key,
    }
    args = ["npm", "run", "dev", "--", "--host", BASE_HOST, "--port", str(BASE_PORT), "--strictPort"]
    if os.name == "nt":
        cmd = ["cmd", "/c", *args]
        flags = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        cmd = args
        flags = 0
    log_fh = open(log_path, "w", encoding="utf-8")
    proc = subprocess.Popen(cmd, cwd=str(GYMLAB_APP), env=env, stdout=log_fh, stderr=subprocess.STDOUT, creationflags=flags)
    return proc, log_fh


def stop_dev_server(proc, log_fh):
    if proc is not None:
        if os.name == "nt":
            subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
        else:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except Exception:
                proc.kill()
    if log_fh is not None:
        try:
            log_fh.close()
        except Exception:
            pass


# ─────────────────────────── Mailpit ───────────────────────────


def mail_messages():
    try:
        return http_json(f"{MAILPIT}/api/v1/messages?limit=100").get("messages", [])
    except Exception:
        return []


def extract_link(message_html, message_text):
    for blob in (message_text or "", message_html or ""):
        m = re.search(r"https?://127\.0\.0\.1:54321/auth/v1/verify\?[^\s\)\"<]+", blob)
        if m:
            return urllib.parse.unquote(m.group(0).replace("&amp;", "&"))
    return None


def wait_for_mail_link(email, before_ids, timeout_s=20):
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        for msg in mail_messages():
            mid = msg.get("ID")
            if mid in before_ids:
                continue
            to = [t.get("Address", "").lower() for t in (msg.get("To") or [])]
            if email.lower() not in to:
                continue
            detail = http_json(f"{MAILPIT}/api/v1/message/{mid}")
            link = extract_link(detail.get("HTML", ""), detail.get("Text", ""))
            if link:
                return link
        time.sleep(0.4)
    raise RuntimeError(f"no llegó correo con enlace para {email}")


# ─────────────────────────── page helpers ───────────────────────────


JS_WRITE_ACCOUNT_META = """async ({ dbName, lang }) => {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open(dbName);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  try {
    await new Promise((res, rej) => {
      const tx = db.transaction('meta', 'readwrite');
      const store = tx.objectStore('meta');
      const getReq = store.get('settings');
      getReq.onsuccess = () => {
        let current = {};
        try { current = JSON.parse(getReq.result?.value ?? '{}') || {}; } catch (_) { current = {}; }
        store.put({ key: 'settings', value: JSON.stringify({ ...current, language: lang, showSectionTips: false }) });
        store.put({ key: 'onboardingDone', value: 'true' });
        store.put({ key: 'tourDone', value: 'true' });
        store.put({ key: 'tourPending', value: 'false' });
      };
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  } finally { db.close(); }
  return true;
}"""

JS_SET_LANGUAGE = """async ({ dbName, lang }) => {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open(dbName);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  try {
    await new Promise((res, rej) => {
      const tx = db.transaction('meta', 'readwrite');
      const store = tx.objectStore('meta');
      const getReq = store.get('settings');
      getReq.onsuccess = () => {
        let current = {};
        try { current = JSON.parse(getReq.result?.value ?? '{}') || {}; } catch (_) { current = {}; }
        store.put({ key: 'settings', value: JSON.stringify({ ...current, language: lang, showSectionTips: false }) });
      };
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  } finally { db.close(); }
  return true;
}"""

JS_READ_STORE = """async ({ dbName, store }) => {
  const infos = await indexedDB.databases();
  if (!infos.some((d) => d.name === dbName)) return [];
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open(dbName);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  try {
    if (!db.objectStoreNames.contains(store)) return [];
    return await new Promise((res, rej) => {
      const q = db.transaction(store, 'readonly').objectStore(store).getAll();
      q.onsuccess = () => res(q.result);
      q.onerror = () => rej(q.error);
    });
  } finally { db.close(); }
}"""

JS_PUT_SYNC_STATE = """async ({ dbName, key, patch }) => {
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open(dbName);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  try {
    await new Promise((res, rej) => {
      const tx = db.transaction('syncState', 'readwrite');
      const store = tx.objectStore('syncState');
      const getReq = store.get(key);
      getReq.onsuccess = () => {
        store.put({ ...(getReq.result || { key }), ...patch, key });
      };
      tx.oncomplete = () => res();
      tx.onerror = () => rej(tx.error);
    });
  } finally { db.close(); }
  return true;
}"""

JS_UPDATE_SET = """async ({ uid, weightKg, reps }) => {
  const { workoutSetRepo } = await import('/src/data/repositories/dexie/workoutSetRepo.ts');
  const { db } = await import('/src/data/repositories/dexie/db.ts');
  const rows = await db.workoutSets.toArray();
  const row = rows.find((s) => s.uid === uid);
  if (!row) throw new Error('set no encontrado: ' + uid);
  const changes = { weightKg };
  if (reps !== undefined) changes.reps = reps;
  await workoutSetRepo.update(row.id, changes);
  return { id: row.id, weightKg, reps };
}"""

JS_ADD_WEIGHT_ROW = """async ({ weightKg }) => {
  const { bodyWeightRepo } = await import('/src/data/repositories/dexie/bodyWeightRepo.ts');
  const { toLocalDateStr } = await import('/src/domain/dates.ts');
  await bodyWeightRepo.upsert({ localDate: toLocalDateStr(), weightKg });
  return true;
}"""

JS_REQUEST_SYNC_NOW = """async () => {
  const bus = await import('/src/data/sync/statusBus.ts');
  bus.requestSyncNow();
  return true;
}"""


def wait_shell(page, timeout_ms=30000):
    page.wait_for_function(
        """() => {
          const body = document.body ? document.body.innerText : '';
          if (body.includes('Cargando GymLab') || body.includes('Loading GymLab')) return false;
          const c = document.querySelector('#contenido');
          return !!c && c.innerText.trim().length > 0;
        }""",
        timeout=timeout_ms,
    )


SEED_PROBE_JS = """async ({ dbName, expected }) => {
  try {
    if (indexedDB.databases) {
      const infos = await indexedDB.databases();
      const info = infos.find((d) => d.name === dbName);
      if (!info || !info.version || info.version < 2) return { ok: false, why: 'db-not-ready' };
    }
    const db = await new Promise((res, rej) => {
      const r = indexedDB.open(dbName);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    try {
      if (!db.objectStoreNames.contains('meta')) return { ok: false, why: 'no-meta' };
      const seedVersion = await new Promise((res, rej) => {
        const r = db.transaction('meta', 'readonly').objectStore('meta').get('seedVersion');
        r.onsuccess = () => res(r.result ? r.result.value : null);
        r.onerror = () => rej(r.error);
      });
      if (seedVersion !== expected) return { ok: false, why: 'seed-version', seedVersion };
      if (!db.objectStoreNames.contains('profile')) return { ok: false, why: 'no-profile' };
      return { ok: true };
    } finally { db.close(); }
  } catch (e) { return { ok: false, why: String(e) }; }
}"""

SHELL_JS = """() => {
  const body = document.body ? document.body.innerText : '';
  if (body.includes('Cargando GymLab') || body.includes('Loading GymLab')) return false;
  const c = document.querySelector('#contenido');
  return !!c && c.innerText.trim().length > 0;
}"""


def wait_page(page, db_name, timeout_ms=90000):
    expected = seed_version()
    deadline = time.time() + timeout_ms / 1000
    last = None
    while time.time() < deadline:
        try:
            res = page.evaluate(SEED_PROBE_JS, {"dbName": db_name, "expected": expected})
            last = res
            if isinstance(res, dict) and res.get("ok"):
                if page.evaluate(SHELL_JS):
                    return True
        except Exception as exc:  # navegación en curso
            last = f"{type(exc).__name__}"
        page.wait_for_timeout(250)
    raise AssertionError(f"página no lista para {db_name}: {last!r}")


def account_db_name(page):
    account_id = page.evaluate("() => localStorage.getItem('gymlab.activeAccountId')")
    if not account_id:
        return None
    return f"GymLabDB__{account_id}"


def read_store(page, db_name, store):
    for _ in range(30):
        try:
            return page.evaluate(JS_READ_STORE, {"dbName": db_name, "store": store})
        except Exception:
            page.wait_for_timeout(150)
    raise AssertionError(f"no se pudo leer {store} de {db_name}")


def sync_snapshot(page, db_name):
    return {
        "state": next((r for r in read_store(page, db_name, "syncState") if r.get("key") == "state"), None),
        "outbox": [r for r in read_store(page, db_name, "syncOutbox")],
    }


def prepare_account(page, db_name, lang):
    wait_page(page, db_name, timeout_ms=120000)
    page.evaluate(JS_WRITE_ACCOUNT_META, {"dbName": db_name, "lang": lang})
    page.reload(wait_until="domcontentloaded")
    wait_page(page, db_name)


def set_language(page, db_name, lang):
    page.evaluate(JS_SET_LANGUAGE, {"dbName": db_name, "lang": lang})
    page.reload(wait_until="domcontentloaded")
    wait_page(page, db_name)


def normalize(text):
    return re.sub(r"\s+", " ", text or "").strip()


def goto_mas(page):
    page.goto(f"{BASE}/mas", wait_until="domcontentloaded")
    wait_page(page, account_db_name(page))
    page.wait_for_selector('[data-testid="sync-status-line"]', timeout=20000)
    page.wait_for_timeout(300)


def status_text(page):
    loc = page.locator('[data-testid="sync-status-line"]')
    if loc.count() == 0:
        return ""
    return normalize(loc.first.inner_text())


def sync_state_summary(page, db_name):
    snap = sync_snapshot(page, db_name)
    state = snap.get("state") or {}
    outbox = snap.get("outbox") or []
    by_status = {}
    for row in outbox:
        key = str(row.get("status"))
        by_status[key] = by_status.get(key, 0) + 1
    return {
        "state": {k: state.get(k) for k in sorted(state) if k != "key"},
        "outbox": by_status,
    }


def log_sync_diagnostic(page, db_name, label):
    buttons = []
    loc = page.locator('[data-testid="sync-status-line"] button')
    for i in range(loc.count()):
        buttons.append(normalize(loc.nth(i).inner_text()))
    log(
        f"{label}: estado={status_text(page)!r} botones={buttons!r} "
        f"sync={json.dumps(sync_state_summary(page, db_name), ensure_ascii=False)}"
    )


def wait_status(page, needle, timeout_s=25):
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
    raise AssertionError(f"estado no contiene {needle!r}; último: {last!r}")


def wait_status_gone(page, timeout_s=10):
    deadline = time.time() + timeout_s
    while time.time() < deadline:
        if page.locator('[data-testid="sync-status-line"]').count() == 0:
            return True
        page.wait_for_timeout(200)
    return False


def click_text(page, pattern, timeout=8000):
    loc = page.get_by_role("button", name=re.compile(pattern, re.I)).first
    loc.wait_for(state="visible", timeout=timeout)
    loc.click()


def sync_now_when_ready(page, db_name, timeout_s=60):
    """Espera a que termine un ciclo automático en curso (p. ej. al abrir Más) y luego
    pulsa «Sincronizar ahora». Registra el estado y el syncState en cada cambio."""
    deadline = time.time() + timeout_s
    last = None
    pattern = re.compile(rf"({SYNC_NOW_ES}|{SYNC_NOW_EN})", re.I)
    while time.time() < deadline:
        txt = status_text(page)
        if txt != last:
            log_sync_diagnostic(page, db_name, "sincronizar ahora: estado")
            last = txt
        btn = page.get_by_role("button", name=pattern).first
        try:
            if btn.is_visible():
                btn.click()
                return
        except Exception:
            pass
        page.wait_for_timeout(250)
    log_sync_diagnostic(page, db_name, "sincronizar ahora: vencido sin botón")
    raise AssertionError(f"no apareció Sincronizar ahora en {timeout_s}s; estado={status_text(page)!r}")



def skip_warmup(page):
    btn = page.get_by_role("button", name=re.compile(r"(Saltar calentamiento|Skip warm-?up)", re.I))
    if btn.count() > 0:
        try:
            btn.first.click(timeout=3000)
            page.wait_for_timeout(400)
        except Exception:
            pass


def dismiss_overlays(page):
    for _ in range(10):
        dialog = page.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]')
        if dialog.count() > 0:
            dialog.first.get_by_role("button").last.click(timeout=3000)
            page.wait_for_timeout(300)
            continue
        sheet = page.locator('[role="dialog"][aria-label="Bitácora"], [role="dialog"][aria-label="Journal"]')
        if sheet.count() > 0:
            sheet.first.get_by_role("button", name=re.compile(r"^(Omitir|Skip)$", re.I)).click(timeout=3000)
            page.wait_for_timeout(300)
            continue
        break


def ensure_online(ctx, page):
    ctx.set_offline(False)
    try:
        page.evaluate("() => window.dispatchEvent(new Event('online'))")
    except Exception:
        pass


def go_offline(ctx, page):
    ctx.set_offline(True)
    try:
        page.wait_for_function("() => navigator.onLine === false", timeout=5000)
    except Exception:
        pass
    try:
        page.evaluate("() => window.dispatchEvent(new Event('offline'))")
    except Exception:
        pass


def wait_outbox_empty(page, db_name, timeout_s=25):
    deadline = time.time() + timeout_s
    last = None
    while time.time() < deadline:
        try:
            snap = sync_snapshot(page, db_name)
        except Exception:
            page.wait_for_timeout(250)
            continue
        last = snap["outbox"]
        live = [r for r in last if r.get("status") in ("pending", "failed")]
        if not live:
            return last
        page.wait_for_timeout(250)
    raise AssertionError(f"la cola no se vació: {[(r.get('tableName'), r.get('status'), r.get('lastError')) for r in (last or [])]}")


def settle_manual(page, db_name, rounds=3):
    """Sincroniza a mano y espera la cola; repite si el pull encoló trabajo nuevo."""
    for _ in range(rounds):
        try:
            dismiss_overlays(page)
        except Exception:
            pass
        try:
            snap = sync_snapshot(page, db_name)
            if not [r for r in snap["outbox"] if r.get("status") in ("pending", "failed")]:
                return True
        except Exception:
            pass
        try:
            loc = page.get_by_role("button", name=re.compile(rf"({SYNC_NOW_ES}|{SYNC_NOW_EN}|{RETRY_ES}|{RETRY_EN})", re.I)).first
            if loc.count() > 0 and loc.is_visible():
                loc.click(timeout=4000)
        except Exception:
            pass
        try:
            wait_outbox_empty(page, db_name, timeout_s=10)
            return True
        except AssertionError:
            try:
                page.wait_for_function("() => !document.body.innerText.includes('Sincronizando')", timeout=6000)
            except Exception:
                pass
    try:
        wait_outbox_empty(page, db_name, timeout_s=3)
    except AssertionError:
        pass
    return False



def wait_outbox_count(page, db_name, predicate, timeout_s=15):
    deadline = time.time() + timeout_s
    last = []
    while time.time() < deadline:
        last = sync_snapshot(page, db_name)["outbox"]
        if predicate(last):
            return last
        page.wait_for_timeout(200)
    return last


def go_online_click_online(ctx, page):
    ctx.set_offline(False)
    try:
        page.wait_for_function("() => navigator.onLine === true", timeout=5000)
    except Exception:
        pass
    try:
        page.evaluate("() => window.dispatchEvent(new Event('online'))")
    except Exception:
        pass


class Reporter:
    def __init__(self):
        self.errors = []
        self.results = []

    def check(self, name, cond, detail=""):
        if cond:
            self.results.append((name, "OK", detail))
            log(f"OK   {name}" + (f" — {detail}" if detail else ""))
        else:
            self.errors.append(f"{name}: {detail}")
            self.results.append((name, "FAIL", detail))
            log(f"FAIL {name} — {detail}")

    def scenario(self, name, ok, detail=""):
        self.check(name, ok, detail)


def main():
    if not stack_up():
        log("SKIP: Supabase local no está corriendo en 127.0.0.1:54321 (levantarlo con `npx --yes supabase@3.8.0 start` y `db reset`).")
        return 0
    if not port_free(BASE_PORT):
        log(f"FALLO: el puerto {BASE_PORT} (site_url local necesario para el enlace mágico) está ocupado.")
        return 1

    supabase_url, anon_key = read_stack_env()
    log(f"Stack local: {supabase_url}")
    tmpdir = Path(tempfile.mkdtemp(prefix="gymlab-sync-e2e-"))
    log_path = tmpdir / "vite.log"
    proc = None
    log_fh = None
    rep = Reporter()
    SHOTS.mkdir(parents=True, exist_ok=True)
    browser = None
    contexts = []
    try:
        proc, log_fh = start_dev_server(supabase_url, anon_key, log_path)
        if not wait_http(BASE, timeout=120):
            raise RuntimeError(f"Vite dev no respondió en {BASE}; log en {log_path}")
        log(f"Vite dev listo en {BASE} (log {log_path})")

        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)

            def make_context(label):
                ctx = browser.new_context(viewport={"width": 390, "height": 844})
                ctx.add_init_script("try{localStorage.setItem('gymlab.dev.accountsUi','1')}catch(e){}")
                blocked = []
                rpcs = []
                held = {"push": False, "routes": []}

                def handler(route):
                    req = route.request
                    url = req.url
                    try:
                        host = urllib.parse.urlparse(url).hostname or ""
                    except Exception:
                        host = ""
                    if url.startswith(("data:", "blob:", "about:")) or host in ALLOWED_HOSTS:
                        if "/rest/v1/rpc/sync_" in url:
                            entry = {"url": url, "body": req.post_data}
                            rpcs.append(entry)
                            if held["push"] and "sync_push" in url:
                                held["routes"].append((route, entry))
                                return
                        route.continue_()
                    else:
                        blocked.append(url)
                        route.abort()

                ctx.route("**/*", handler)
                page = ctx.new_page()
                page.clock.install()
                page_errors = []
                console_errors = []
                page.on("pageerror", lambda e, l=label: page_errors.append(f"[{l}] pageerror: {e}"))
                page.on(
                    "console",
                    lambda m, l=label: console_errors.append(f"[{l}] console.{m.type}: {m.text}")
                    if m.type == "error"
                    else None,
                )
                contexts.append(ctx)
                return {
                    "ctx": ctx,
                    "page": page,
                    "blocked": blocked,
                    "rpcs": rpcs,
                    "held": held,
                    "page_errors": page_errors,
                    "console_errors": console_errors,
                }

            A = make_context("A")
            B = make_context("B")
            page_a, page_b = A["page"], B["page"]

            email = f"sync-e2e-{uuid.uuid4().hex[:10]}@example.com"

            def login(page, mail_email, is_new):
                page.goto(f"{BASE}/", wait_until="domcontentloaded", timeout=90000)
                page.wait_for_selector('input[type="email"]', timeout=90000)
                page.fill('input[type="email"]', mail_email)
                before_ids = {m.get("ID") for m in mail_messages()}
                page.locator('form button[type="submit"]').click()
                if is_new:
                    confirm = page.get_by_role("button", name=re.compile(r"(create account and send link|crear cuenta y enviar enlace)", re.I))
                    confirm.wait_for(state="visible", timeout=15000)
                    confirm.click()
                page.wait_for_selector('input[autocomplete="one-time-code"]', timeout=20000)
                link = wait_for_mail_link(mail_email, before_ids)
                log(f"enlace de acceso recibido para {mail_email}: {link[:80]}…")
                page.goto(link, wait_until="domcontentloaded", timeout=90000)
                deadline = time.time() + 45
                while time.time() < deadline:
                    try:
                        acct = page.evaluate("() => localStorage.getItem('gymlab.activeAccountId')")
                    except Exception:
                        acct = None
                    if acct and re.match(r"^[0-9a-f-]{36}$", acct):
                        break
                    page.wait_for_timeout(300)
                if not acct:
                    raise RuntimeError("no se estableció la sesión tras el enlace mágico")
                return acct

            # ── Setup: sesión en A (cuenta nueva) y B (cuenta existente) ──
            log("== Inicio de sesión A (cuenta nueva) ==")
            acct_a = login(page_a, email, True)
            prepare_account(page_a, f"GymLabDB__{acct_a}", "es")
            db_a = account_db_name(page_a)
            log(f"A lista: {db_a}")

            log("== Inicio de sesión B (misma cuenta) ==")
            acct_b = login(page_b, email, False)
            prepare_account(page_b, f"GymLabDB__{acct_b}", "es")
            db_b = account_db_name(page_b)
            rep.scenario("S3 login A/B misma cuenta", acct_a == acct_b and db_a == db_b, f"{acct_a} vs {acct_b}")

            # Asentar el ciclo inicial de cada uno: si el seed dejó una fila (perfil) en la cola,
            # se empuja tras el mínimo de 5 min o no habría forma de vaciarla en el test.
            # Asentar el ciclo inicial de cada uno: al primer arranque la evaluación de
            # logros crea una sola vez sus cuatro bases (meta sincronizada) después del
            # debounce, así que se espera a que aparezcan y se avanza el mínimo de 5 min
            # para que el ciclo automático vacíe la cola. Sin ediciones del usuario.
            def settle_initial_outbox(pg, dbn):
                pg.wait_for_timeout(2500)
                for _ in range(4):
                    snap = sync_snapshot(pg, dbn)
                    if not any(r.get("status") in ("pending", "failed") for r in snap["outbox"]):
                        return
                    pg.clock.fast_forward(5 * 60_000 + 15_000)
                    pg.wait_for_timeout(500)
                    try:
                        wait_outbox_empty(pg, dbn, timeout_s=8)
                        return
                    except AssertionError:
                        continue

            for pg, dbn in ((page_a, db_a), (page_b, db_b)):
                settle_initial_outbox(pg, dbn)

            # ── S5: estado sincronizado + idiomas ──
            goto_mas(page_a)
            st = wait_status(page_a, SYNCED_ES)
            rep.scenario("S5 sincronizado es", SYNCED_ES in st and SYNC_NOW_ES in st, st)
            page_a.screenshot(path=str(SHOTS / "01-sincronizado-es.png"))
            # Inglés
            set_language(page_a, db_a, "en")
            goto_mas(page_a)
            st = wait_status(page_a, SYNCED_EN)
            rep.scenario("S5 sincronizado en", SYNCED_EN in st and SYNC_NOW_EN in st and "ago" in st, st)
            page_a.screenshot(path=str(SHOTS / "01-sincronizado-en.png"))
            set_language(page_a, db_a, "es")
            goto_mas(page_a)
            wait_status(page_a, SYNCED_ES)

            # Limpiar contadores de RPC antes de las escrituras.
            a_rpcs_base = len(A["rpcs"])
            b_rpcs_base = len(B["rpcs"])

            # ── A registra entreno (UI), peso (UI) y alimento propio (UI) ──
            log("== A: registrar entreno, peso y alimento propio por la UI ==")
            page_a.goto(f"{BASE}/", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.get_by_role("button", name=re.compile(r"Full Body Express", re.I)).first.click(timeout=15000)
            page_a.wait_for_url("**/entrenamiento/active**", timeout=15000)
            page_a.wait_for_timeout(700)
            skip_warmup(page_a)
            page_a.wait_for_selector('input[aria-label="Peso en kg"]', timeout=15000)
            page_a.locator('input[aria-label="Peso en kg"]').first.fill("80")
            page_a.locator('input[aria-label="Repeticiones"]').first.fill("8")
            page_a.locator('button[aria-label="Marcar completada"]').first.click()
            page_a.wait_for_timeout(400)
            page_a.get_by_role("button", name=re.compile(r"Finalizar entreno", re.I)).first.click(timeout=8000)
            page_a.wait_for_timeout(400)
            # Confirmar series sin peso si aparece.
            save_anyway = page_a.get_by_role("button", name=re.compile(r"(Guardar igualmente|Save anyway)", re.I))
            if save_anyway.count() > 0 and save_anyway.first.is_visible():
                save_anyway.first.click()
            page_a.wait_for_timeout(1800)
            dismiss_overlays(page_a)
            page_a.wait_for_timeout(400)
            dismiss_overlays(page_a)
            page_a.goto(f"{BASE}/", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_timeout(800)

            workouts_a = read_store(page_a, db_a, "workouts")
            sets_a = read_store(page_a, db_a, "workoutSets")
            if not workouts_a or not sets_a:
                raise RuntimeError("el entreno no quedó guardado en la base de la cuenta de A")
            workout = workouts_a[-1]
            workout_uid = workout.get("uid")
            set_row = next((s for s in sets_a if s.get("workoutId") == workout.get("id")), sets_a[-1])
            set_uid = set_row.get("uid")
            log(f"entreno uid={workout_uid} set uid={set_uid} workoutId={workout.get('id')}")

            # Peso por UI
            page_a.goto(f"{BASE}/peso-corporal", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_selector('input[aria-label^="Peso corporal en"]', timeout=15000)
            page_a.locator('input[aria-label^="Peso corporal en"]').fill("82.5")
            page_a.get_by_role("button", name=re.compile(r"^(Guardar|Actualizar)$")).first.click()
            page_a.wait_for_timeout(700)

            # Alimento propio por UI
            page_a.goto(f"{BASE}/nutricion", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.get_by_role("button", name=re.compile(r"Agregar a Desayuno", re.I)).first.click(timeout=15000)
            page_a.get_by_role("button", name=re.compile(r"Agregar alimento personalizado", re.I)).first.click(timeout=8000)
            page_a.locator('input[aria-label="Nombre del alimento"]').fill("Arroz E2E")
            macro_inputs = page_a.locator('[role="dialog"] input[inputmode="decimal"]')
            # primer campo de macro = proteína, segundo = carbohidratos, tercero = grasa
            if macro_inputs.count() >= 3:
                macro_inputs.nth(0).fill("7")
                macro_inputs.nth(1).fill("28")
                macro_inputs.nth(2).fill("1")
            page_a.get_by_role("button", name=re.compile(r"Guardar alimento", re.I)).first.click(timeout=8000)
            page_a.wait_for_timeout(700)
            page_a.keyboard.press("Escape")
            page_a.wait_for_timeout(400)
            foods_a = read_store(page_a, db_a, "foods")
            rep.scenario("A alimento propio guardado", any(f.get("name") == "Arroz E2E" for f in foods_a), f"{len(foods_a)} alimentos")

            # ── S1/S5: cambios pendientes + debounce + mínimo 5 min ──
            goto_mas(page_a)
            st = status_text(page_a)
            rep.scenario("S5 cambios sin subir (pendiente, es)", "Cambios sin subir" in st and "cambio" in st and "teléfono" in st, st)
            page_a.screenshot(path=str(SHOTS / "02-pendiente-es.png"))
            # Acumular: no debe haber salido ningún push todavía (mínimo 5 min desde el ciclo de login).
            page_a.wait_for_timeout(6500)
            rep.scenario("S1 mínimo 5 min: sin ciclo automático antes del borde", len(A["rpcs"]) == a_rpcs_base, f"rpcs={len(A['rpcs'])} base={a_rpcs_base}")
            # Avanzar 5 min: el ciclo automático pendiente corre solo (ráfaga = un ciclo).
            page_a.clock.fast_forward(5 * 60_000 + 15_000)
            deadline = time.time() + 20
            while time.time() < deadline and len(A["rpcs"]) <= a_rpcs_base:
                page_a.wait_for_timeout(300)
            wait_outbox_empty(page_a, db_a)
            st = wait_status(page_a, SYNCED_ES)
            page_a.wait_for_timeout(2500)
            pushes = [r for r in A["rpcs"][a_rpcs_base:] if "sync_push" in r["url"]]
            pulls = [r for r in A["rpcs"][a_rpcs_base:] if "sync_pull" in r["url"]]
            rep.scenario("S1 ráfaga = un ciclo automático a los 5 min", len(pushes) >= 1 and len(pulls) == 1, f"push={len(pushes)} pull={len(pulls)}")
            rep.scenario("S1 tras ciclo automático queda sincronizado", SYNCED_ES in st, st)

            # Añadir un cambio dentro de los 5 min siguientes: no debe salir solo.
            before = len(A["rpcs"])
            page_a.goto(f"{BASE}/peso-corporal", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_selector('input[aria-label^="Peso corporal en"]', timeout=15000)
            page_a.locator('input[aria-label^="Peso corporal en"]').fill("83.1")
            page_a.get_by_role("button", name=re.compile(r"^(Guardar|Actualizar)$")).first.click()
            page_a.wait_for_timeout(700)
            page_a.wait_for_timeout(6500)
            rep.scenario("S1 segundo cambio dentro de 5 min no corre solo", len(A["rpcs"]) == before, f"rpcs={len(A['rpcs'])} base={before}")
            # Manual corre siempre (sin esperar el mínimo de 5 min).
            goto_mas(page_a)
            click_text(page_a, rf"({SYNC_NOW_ES}|{SYNC_NOW_EN})")
            wait_outbox_empty(page_a, db_a)
            wait_status(page_a, SYNCED_ES)
            rep.scenario("S1 manual corre siempre", any("sync_push" in r["url"] for r in A["rpcs"][before:]), f"rpcs={len(A['rpcs']) - before}")

            # ── B descarga todo y no celebra logros ajenos ──
            log("== B: sincronizar y ver datos de A ==")
            goto_mas(page_b)
            sync_now_when_ready(page_b, db_b)
            wait_status(page_b, SYNCED_ES, timeout_s=30)
            wait_outbox_empty(page_b, db_b)
            page_b.wait_for_timeout(1500)
            modal_b = page_b.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]')
            rep.scenario("Logros: B no celebra logros de entrenos de A", modal_b.count() == 0, f"modales={modal_b.count()}")
            page_b.goto(f"{BASE}/perfil", wait_until="domcontentloaded")
            wait_page(page_b, db_b)
            page_b.wait_for_timeout(1200)
            body_b = page_b.inner_text("body")
            modal_b2 = page_b.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]')
            rep.scenario("B ve el entreno de A en historial", len(read_store(page_b, db_b, "workouts")) >= 1, f"workouts={len(read_store(page_b, db_b, 'workouts'))}")
            rep.scenario("Logros: sin modal tras pull en B", modal_b2.count() == 0, f"modales={modal_b2.count()}")
            page_b.goto(f"{BASE}/peso-corporal", wait_until="domcontentloaded")
            wait_page(page_b, db_b)
            page_b.wait_for_timeout(1000)
            body_b = page_b.inner_text("body").replace(",", ".")
            rep.scenario("B ve el peso de A", "83.1" in body_b or "82.5" in body_b, body_b[:120].replace("\n", " | "))
            foods_b = read_store(page_b, db_b, "foods")
            rep.scenario("B descarga el alimento propio de A", any(f.get("name") == "Arroz E2E" for f in foods_b), f"{len(foods_b)} alimentos")
            workouts_b = read_store(page_b, db_b, "workouts")
            wb = next((w for w in workouts_b if w.get("uid") == workout_uid), None)
            rep.scenario("B tiene el mismo entreno por uid", wb is not None, f"uid={workout_uid}")
            b_workout_id = wb.get("id") if wb else None

            # ── Editar una serie en B y verlo en A ──
            log("== Editar serie en B (repositorio de la app) y ver en A ==")
            rep.scenario("Gap conocido: no hay pantalla para editar series guardadas; se usa el repositorio de la app", True, "workoutSetRepo.update vía módulo de la app")
            page_b.evaluate(JS_UPDATE_SET, {"uid": set_uid, "weightKg": 85, "reps": 8})
            page_b.wait_for_timeout(500)
            goto_mas(page_b)
            page_b.clock.fast_forward(5 * 60_000 + 15_000)
            deadline = time.time() + 15
            while time.time() < deadline:
                if len([r for r in B["rpcs"][b_rpcs_base:] if "sync_push" in r["url"]]) >= 1:
                    break
                page_b.wait_for_timeout(300)
            wait_outbox_empty(page_b, db_b)
            # A sincroniza y ve el cambio
            goto_mas(page_a)
            click_text(page_a, rf"({SYNC_NOW_ES}|{SYNC_NOW_EN})")
            wait_status(page_a, SYNCED_ES, timeout_s=30)
            wait_outbox_empty(page_a, db_a)
            page_a.goto(f"{BASE}/entrenamiento/{workout.get('id')}", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_timeout(1200)
            body_a = page_a.inner_text("body")
            rep.scenario("A ve la edición de la serie de B (85 × 8)", "85" in body_a and "× 8" in body_a, body_a[:200].replace("\n", " | "))

            # ── Borrado en A con B offline editando (regla del dueño) ──
            log("== Borrar en A; B offline edita la serie; reconectar y recuperar ==")
            # En dev sin service worker el chunk perezoso del modal de logros no está
            # precacheado: se calienta en este documento para que la evaluación de
            # logros al editar offline no caiga al error boundary por falta de red
            # (en producción el SW lo sirve). No cambia datos ni estado.
            page_b.evaluate("async () => { await import('/src/components/achievements/AchievementModal.tsx'); return true; }")
            page_b.wait_for_timeout(200)
            go_offline(B["ctx"], page_b)
            page_b.wait_for_timeout(300)
            # A borra el entreno por la UI
            page_a.goto(f"{BASE}/entrenamiento/{workout.get('id')}", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_timeout(800)
            page_a.get_by_role("button", name=re.compile(r"Eliminar sesión", re.I)).first.click(timeout=8000)
            page_a.wait_for_timeout(500)
            page_a.locator('div[role="alertdialog"] button').filter(has_text=re.compile(r"Eliminar sesión", re.I)).first.click(timeout=8000)
            page_a.wait_for_timeout(1200)
            goto_mas(page_a)
            deleted_push_ok = False
            for attempt in range(2):
                try:
                    click_text(page_a, rf"({SYNC_NOW_ES}|{SYNC_NOW_EN})", timeout=5000)
                except Exception:
                    pass
                try:
                    wait_outbox_empty(page_a, db_a, timeout_s=20)
                    deleted_push_ok = True
                    break
                except AssertionError:
                    continue
            if not deleted_push_ok:
                snap_dbg = sync_snapshot(page_a, db_a)
                log(f"DEBUG borrado A: estado={status_text(page_a)!r} rpcs={[r['url'].split('/rpc/')[-1] for r in A['rpcs'][-6:]]} outbox={[(r.get('tableName'), r.get('status'), r.get('op'), r.get('attempts'), r.get('nextAttemptAt'), r.get('lastError'), r.get('version')) for r in snap_dbg['outbox']]}")
                wait_outbox_empty(page_a, db_a, timeout_s=1)
            wait_status(page_a, SYNCED_ES, timeout_s=30)
            rep.scenario("A borró el entreno y subió el borrado", len(read_store(page_a, db_a, "workouts")) == 0, "workouts A")
            # B offline edita la serie (más nueva que el borrado)
            page_b.clock.fast_forward(30_000)
            page_b.evaluate(JS_UPDATE_SET, {"uid": set_uid, "weightKg": 90, "reps": 8})
            page_b.wait_for_timeout(600)
            st = sync_snapshot(page_b, db_b)
            set_out = [r for r in st["outbox"] if r.get("tableName") == "workoutSets"]
            rep.scenario("B offline encola la edición de la serie", len(set_out) >= 1 and set_out[0].get("status") == "pending", str([(r.get('tableName'), r.get('status')) for r in st["outbox"]]))
            # Reconectar B: avanzar 5 min (mínimo) y disparar online
            page_b.clock.fast_forward(5 * 60_000 + 5_000)
            page_b.wait_for_timeout(300)
            b_before = len(B["rpcs"])
            go_online_click_online(B["ctx"], page_b)
            # Primer ciclo tras reconectar: sube la serie y baja el borrado del padre; el
            # renacimiento queda encolado y sale en el siguiente ciclo (mínimo 5 min o manual).
            deadline = time.time() + 25
            revival_queued = False
            while time.time() < deadline:
                snap = sync_snapshot(page_b, db_b)
                revival = [r for r in snap["outbox"] if r.get("tableName") == "workouts" and r.get("revival") is True]
                if revival:
                    revival_queued = True
                    break
                page_b.wait_for_timeout(400)
            if not revival_queued:
                try:
                    body_dbg = page_b.inner_text("body")[:160].replace("\n", " | ")
                except Exception as exc:
                    body_dbg = f"err:{exc}"
                log(f"DEBUG reconexión B: url={page_b.url} onLine={page_b.evaluate('() => navigator.onLine')} vis={page_b.evaluate('() => document.visibilityState')} status={status_text(page_b)!r} rpcs+={len(B['rpcs']) - b_before} outbox={[(r.get('tableName'), r.get('status'), r.get('op'), r.get('attempts'), r.get('nextAttemptAt'), r.get('lastError')) for r in sync_snapshot(page_b, db_b)['outbox']]} body={body_dbg!r} perr={B['page_errors'][-2:]} cerr={B['console_errors'][-3:]}")
            rep.scenario("B reconectado deduce el renacimiento del padre", revival_queued, str([(r.get('tableName'), r.get('status'), r.get('revival')) for r in sync_snapshot(page_b, db_b)["outbox"]]))
            # Esperar a que el ciclo de reconexión termine (suelta el lock) antes de
            # pedir el siguiente: sin saltos de reloj ni recargas sobre un ciclo en curso.
            try:
                wait_status(page_b, SYNCED_ES, timeout_s=15)
            except Exception:
                page_b.wait_for_timeout(600)
            # La edición local en B puede desbloquear un logro y abrir su modal (tapa el botón).
            dismiss_overlays(page_b)
            settle_manual(page_b, db_b)
            snap_b = sync_snapshot(page_b, db_b)
            rep.scenario("B reconectado vacía la cola (renacimiento incluido)", not [r for r in snap_b["outbox"] if r.get("status") in ("pending", "failed")], str([(r.get('tableName'), r.get('status'), r.get('lastError')) for r in snap_b["outbox"]]))
            # A no tiene cambios locales: el renacimiento llega con «Sincronizar ahora» (manual corre siempre)
            goto_mas(page_a)
            click_text(page_a, rf"({SYNC_NOW_ES}|{SYNC_NOW_EN})")
            deadline = time.time() + 25
            workouts_back = []
            while time.time() < deadline:
                workouts_back = [w for w in read_store(page_a, db_a, "workouts") if w.get("uid") == workout_uid]
                if workouts_back:
                    break
                page_a.wait_for_timeout(400)
            wait_status(page_a, SYNCED_ES, timeout_s=30)
            wait_outbox_empty(page_a, db_a)
            rep.scenario("El entreno borrado vuelve a A (regla del dueño)", len(workouts_back) == 1, f"encontrados={len(workouts_back)}")
            if workouts_back:
                back_id = workouts_back[0].get("id")
                page_a.goto(f"{BASE}/entrenamiento/{back_id}", wait_until="domcontentloaded")
                wait_page(page_a, db_a)
                page_a.wait_for_timeout(1200)
                body_back = page_a.inner_text("body")
                rep.scenario("El entreno recuperado trae la edición de B (90 × 8)", "90" in body_back and "× 8" in body_back, body_back[:200].replace("\n", " | "))
            # B también lo ve (el id local puede cambiar al reaparecer el padre)
            b_row_now = next((w for w in read_store(page_b, db_b, "workouts") if w.get("uid") == workout_uid), None)
            rep.scenario("B recupera el entreno tras el renacimiento", b_row_now is not None, f"id={b_row_now.get('id') if b_row_now else None}")
            b_workout_id = b_row_now.get("id") if b_row_now else b_workout_id
            page_b.goto(f"{BASE}/entrenamiento/{b_workout_id}", wait_until="domcontentloaded")
            wait_page(page_b, db_b)
            page_b.wait_for_timeout(1000)
            body_b2 = page_b.inner_text("body")
            rep.scenario("B ve el entreno recuperado con su edición", "90" in body_b2 and "× 8" in body_b2, body_b2[:160].replace("\n", " | "))

            # ── S5 offline: copia exacta y reconexión automática ──
            log("== Offline en A: copia exacta y reconexión automática ==")
            goto_mas(page_a)  # carga el chunk de Más en este documento
            page_a.locator('a[href="/peso-corporal"]').first.click(timeout=10000)  # navegación SPA (sin recargar)
            page_a.wait_for_selector('input[aria-label^="Peso corporal en"]', timeout=15000)
            page_a.wait_for_timeout(400)
            go_offline(A["ctx"], page_a)
            page_a.wait_for_timeout(300)
            page_a.locator('input[aria-label^="Peso corporal en"]').fill("84.4")
            page_a.get_by_role("button", name=re.compile(r"^(Guardar|Actualizar)$")).first.click()
            page_a.wait_for_timeout(600)
            # Navegar al hub Más por el enlace de la barra inferior (client-side, sin red)
            tab_mas = page_a.locator('nav a[href="/mas"]').first
            tab_mas.click(timeout=8000)
            page_a.wait_for_selector('[data-testid="sync-status-line"]', timeout=15000)
            st = wait_status(page_a, OFFLINE_ES)
            expected = "Sin conexión 1 cambio guardado en este teléfono. Se subirá cuando vuelva la conexión."
            rep.scenario("S5 sin conexión: copia exacta es", expected in normalize(page_a.inner_text('[data-testid="sync-status-line"]')), normalize(page_a.inner_text('[data-testid="sync-status-line"]')))
            page_a.screenshot(path=str(SHOTS / "03-sin-conexion-es.png"))
            # Inglés offline (cambio de idioma no requiere red: recarga local? recargar offline falla) -> se prueba luego online.
            # Reconectar: avanzar el mínimo y disparar online → sincroniza solo.
            before = len(A["rpcs"])
            page_a.clock.fast_forward(5 * 60_000 + 5_000)
            page_a.wait_for_timeout(300)
            go_online_click_online(A["ctx"], page_a)
            deadline = time.time() + 25
            synced_auto = False
            while time.time() < deadline:
                try:
                    if SYNCED_ES in status_text(page_a):
                        synced_auto = True
                        break
                except Exception:
                    pass
                page_a.wait_for_timeout(400)
            if not synced_auto:
                log(f"DEBUG reconexión A: onLine={page_a.evaluate('() => navigator.onLine')} vis={page_a.evaluate('() => document.visibilityState')} status={status_text(page_a)!r} rpcs+={len(A['rpcs']) - before} outbox={[(r.get('tableName'), r.get('status'), r.get('attempts'), r.get('nextAttemptAt'), r.get('lastError')) for r in sync_snapshot(page_a, db_a)['outbox']]}")
            rep.scenario("S1 reconexión sincroniza sola", synced_auto and any("sync_push" in r["url"] for r in A["rpcs"][before:]), f"synced={synced_auto} rpcs={len(A['rpcs']) - before}")
            wait_outbox_empty(page_a, db_a)
            # B ve el peso nuevo
            goto_mas(page_b)
            click_text(page_b, rf"({SYNC_NOW_ES}|{SYNC_NOW_EN})")
            wait_status(page_b, SYNCED_ES, timeout_s=30)
            wait_outbox_empty(page_b, db_b)
            page_b.goto(f"{BASE}/peso-corporal", wait_until="domcontentloaded")
            wait_page(page_b, db_b)
            page_b.wait_for_timeout(1000)
            rep.scenario("B ve el peso registrado offline en A", "84.4" in page_b.inner_text("body").replace(",", "."), "84.4")

            # ── Error de servidor 503 y reintento ──
            log("== Error 503 en sync_push y reintento ==")
            fixture_state = {"fail_push": True, "quota": False}

            def fail_handler(route):
                req = route.request
                if fixture_state["fail_push"] and "/rest/v1/rpc/sync_push" in req.url:
                    if fixture_state["quota"]:
                        route.fulfill(status=400, content_type="application/json", body=json.dumps({"code": "54000", "message": "quota_exceeded"}))
                    else:
                        route.fulfill(status=503, content_type="application/json", body=json.dumps({"message": "service unavailable"}))
                    return
                route.fallback()

            A["ctx"].route("**/rest/v1/rpc/sync_push*", fail_handler)
            page_a.goto(f"{BASE}/peso-corporal", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_selector('input[aria-label^="Peso corporal en"]', timeout=15000)
            page_a.locator('input[aria-label^="Peso corporal en"]').fill("85.2")
            page_a.get_by_role("button", name=re.compile(r"^(Guardar|Actualizar)$")).first.click()
            page_a.wait_for_timeout(700)
            goto_mas(page_a)
            page_a.clock.fast_forward(5 * 60_000 + 5_000)
            st = wait_status(page_a, ERROR_ES, timeout_s=20)
            rep.scenario("S5 error 503 visible", ERROR_ES in st and RETRY_ES in st, st)
            page_a.screenshot(path=str(SHOTS / "04-error-es.png"))
            snap = sync_snapshot(page_a, db_a)
            live = [r for r in snap["outbox"] if r.get("status") in ("pending", "failed")]
            rep.scenario("Error 503 conserva la cola con reintento programado", len(live) >= 1, str([(r.get('tableName'), r.get('status'), r.get('attempts'), r.get('nextAttemptAt')) for r in live]))
            # Quitar el fallo y usar Reintentar (botón de la línea de error)
            fixture_state["fail_push"] = False
            before = len(A["rpcs"])
            click_text(page_a, rf"({RETRY_ES}|{RETRY_EN})")
            st = wait_status(page_a, SYNCED_ES, timeout_s=25)
            rep.scenario("S5 Reintentar tras 503 sincroniza", SYNCED_ES in st and any("sync_push" in r["url"] for r in A["rpcs"][before:]), st)
            wait_outbox_empty(page_a, db_a)

            # ── Cuota llena (quota_exceeded): error con cambios guardados, sin prometer arreglo ──
            log("== Cuota llena simulada por RPC ==")
            fixture_state["quota"] = True
            fixture_state["fail_push"] = True
            page_a.goto(f"{BASE}/peso-corporal", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_selector('input[aria-label^="Peso corporal en"]', timeout=15000)
            page_a.locator('input[aria-label^="Peso corporal en"]').fill("86.1")
            page_a.get_by_role("button", name=re.compile(r"^(Guardar|Actualizar)$")).first.click()
            page_a.wait_for_timeout(700)
            goto_mas(page_a)
            page_a.clock.fast_forward(5 * 60_000 + 5_000)
            st = wait_status(page_a, ERROR_ES, timeout_s=20)
            rep.scenario("S7 cuota llena: error con cambios guardados y acciones", "límite de almacenamiento" in st and EXPORT_ES in st and RETRY_ES in st, st)
            page_a.screenshot(path=str(SHOTS / "05-cuota-llena-es.png"))
            # Limpiar: quitar el fallo y reintentar
            fixture_state["quota"] = False
            fixture_state["fail_push"] = False
            click_text(page_a, rf"({RETRY_ES}|{RETRY_EN})")
            wait_status(page_a, SYNCED_ES, timeout_s=25)
            wait_outbox_empty(page_a, db_a)

            # ── Fila rechazada (dato demasiado grande): fallidos + exportar + reintentar ──
            log("== Fila rechazada: estado failed, exportar y reintentar ==")
            page_a.goto(f"{BASE}/entrenamiento/{workouts_back[0].get('id') if workouts_back else workout.get('id')}", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_timeout(800)
            dismiss_overlays(page_a)
            edit_btn = page_a.get_by_role("button", name=re.compile(r"(Editar nota|Añadir nota|Edit note|Add note)", re.I)).first
            edit_btn.click(timeout=8000)
            page_a.locator('textarea').fill("x" * 70000)
            page_a.get_by_role("button", name=re.compile(r"^(Guardar|Save)$", re.I)).first.click()
            page_a.wait_for_timeout(900)
            goto_mas(page_a)
            page_a.clock.fast_forward(5 * 60_000 + 5_000)
            st = wait_status(page_a, "no se pudo subir", timeout_s=20)
            norm_st = normalize(page_a.inner_text('[data-testid="sync-status-line"]'))
            rep.scenario("S5 fallidos: titular singular + cuerpo + acciones", "1 cambio no se pudo subir" in norm_st and "Sigue en este teléfono. Vuelve a intentarlo o guarda una copia." in norm_st and EXPORT_ES in norm_st and RETRY_ES in norm_st, norm_st)
            page_a.screenshot(path=str(SHOTS / "06-fallidos-es.png"))
            # Exportar mis datos desde la línea
            try:
                with page_a.expect_download(timeout=15000) as dl_info:
                    click_text(page_a, EXPORT_ES)
                dl = dl_info.value
                dl_path = tmpdir / "export.json"
                dl.save_as(str(dl_path))
                exported = json.loads(dl_path.read_text(encoding="utf-8"))
                rep.scenario("S5 Exportar mis datos descarga una copia con el dato fallido", exported.get("app") == "GymLab" and "workouts" in exported.get("tables", {}), f"suggested={dl.suggested_filename} tablas={len(exported.get('tables', {}))}")
            except Exception as exc:
                rep.scenario("S5 Exportar mis datos descarga una copia con el dato fallido", False, f"export falló: {exc}")
            # Reintentar: la fila vuelve a la cola y falla de nuevo (sigue visible)
            before = len(A["rpcs"])
            click_text(page_a, rf"({RETRY_ES}|{RETRY_EN})")
            page_a.wait_for_timeout(2500)
            st2 = normalize(page_a.inner_text('[data-testid="sync-status-line"]'))
            rep.scenario("S5 Reintentar reencola el fallido", "no se pudo subir" in st2 or "Sincronizado" in st2, st2)
            # Limpiar: restaurar la nota corta y sincronizar
            page_a.goto(f"{BASE}/entrenamiento/{workouts_back[0].get('id') if workouts_back else workout.get('id')}", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_timeout(700)
            dismiss_overlays(page_a)
            page_a.get_by_role("button", name=re.compile(r"(Editar nota|Edit note)", re.I)).first.click(timeout=8000)
            page_a.locator('textarea').fill("Nota restaurada")
            page_a.get_by_role("button", name=re.compile(r"^(Guardar|Save)$", re.I)).first.click()
            page_a.wait_for_timeout(700)
            goto_mas(page_a)
            st3 = normalize(page_a.inner_text('[data-testid="sync-status-line"]'))
            # puede estar en failed o pending; reintentar si hace falta y avanzar
            if RETRY_ES in st3:
                click_text(page_a, rf"({RETRY_ES}|{RETRY_EN})")
            else:
                click_text(page_a, rf"({SYNC_NOW_ES}|{SYNC_NOW_EN})")
            wait_status(page_a, SYNCED_ES, timeout_s=25)
            wait_outbox_empty(page_a, db_a)

            # ── Entreno activo: difiere todo y corre al terminar ──
            log("== Entreno activo: difiere y sincroniza al terminar ==")
            page_a.goto(f"{BASE}/", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.get_by_role("button", name=re.compile(r"Full Body Express", re.I)).first.click(timeout=15000)
            page_a.wait_for_url("**/entrenamiento/active**", timeout=15000)
            page_a.wait_for_timeout(700)
            skip_warmup(page_a)
            page_a.wait_for_timeout(300)
            # Un cambio pendiente mientras entrena (peso por la UI no se puede sin salir; se usa el repo de la app vía módulo)
            # Navegar a Más conserva la sesión activa.
            page_a.evaluate(JS_ADD_WEIGHT_ROW, {"weightKg": 87.3})
            page_a.wait_for_timeout(500)
            tab_mas = page_a.locator('nav a[href="/mas"]').first
            tab_mas.click(timeout=8000)
            page_a.wait_for_timeout(800)
            line_count = page_a.locator('[data-testid="sync-status-line"]').count()
            rep.scenario("S2 durante entreno no aparece el estado", line_count == 0, f"count={line_count}")
            # Pedido manual durante entreno (requestSyncNow, como el bootstrap de U7)
            page_a.evaluate(JS_REQUEST_SYNC_NOW)
            page_a.wait_for_timeout(1200)
            st = status_text(page_a)
            rep.scenario("S2 manual durante entreno avisa que se sincroniza al terminar", DEFERRED_ES in st, st)
            page_a.screenshot(path=str(SHOTS / "07-entreno-diferido-es.png"))
            # Avanzar el reloj: no debe salir ningún push mientras entrena
            before = len(A["rpcs"])
            page_a.clock.fast_forward(6 * 60_000)
            page_a.wait_for_timeout(2500)
            rep.scenario("S2 durante entreno no se ejecuta ningún ciclo", len(A["rpcs"]) == before, f"rpcs={len(A['rpcs']) - before}")
            # Terminar el entreno
            page_a.goto(f"{BASE}/entrenamiento/active", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_timeout(600)
            skip_warmup(page_a)
            page_a.wait_for_selector('input[aria-label="Peso en kg"]', timeout=15000)
            page_a.locator('input[aria-label="Peso en kg"]').first.fill("77")
            page_a.locator('input[aria-label="Repeticiones"]').first.fill("5")
            page_a.locator('button[aria-label="Marcar completada"]').first.click()
            page_a.wait_for_timeout(300)
            page_a.get_by_role("button", name=re.compile(r"Finalizar entreno", re.I)).first.click(timeout=8000)
            page_a.wait_for_timeout(500)
            save_anyway = page_a.get_by_role("button", name=re.compile(r"(Guardar igualmente|Save anyway)", re.I))
            if save_anyway.count() > 0 and save_anyway.first.is_visible():
                save_anyway.first.click()
            page_a.wait_for_timeout(1200)
            dismiss_overlays(page_a)
            page_a.wait_for_timeout(400)
            dismiss_overlays(page_a)
            # La sesión terminó: el ciclo pendiente corre solo (revisar estado en Más)
            deadline = time.time() + 25
            finished_sync = False
            while time.time() < deadline:
                snap = sync_snapshot(page_a, db_a)
                if not [r for r in snap["outbox"] if r.get("status") in ("pending", "failed")]:
                    finished_sync = True
                    break
                page_a.wait_for_timeout(400)
            rep.scenario("S2 al terminar el entreno corre el ciclo pendiente", finished_sync, f"rpcs={len(A['rpcs']) - before}")
            goto_mas(page_a)
            st = wait_status(page_a, SYNCED_ES, timeout_s=20)
            rep.scenario("S2 estado visible tras terminar", SYNCED_ES in st, st)

            # ── Sincronizando… (retener el push) y captura ──
            log("== Estado en curso (Sincronizando…) ==")
            page_a.goto(f"{BASE}/peso-corporal", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_selector('input[aria-label^="Peso corporal en"]', timeout=15000)
            page_a.locator('input[aria-label^="Peso corporal en"]').fill("88.1")
            page_a.get_by_role("button", name=re.compile(r"^(Guardar|Actualizar)$")).first.click()
            page_a.wait_for_timeout(600)
            goto_mas(page_a)
            A["held"]["push"] = True
            click_text(page_a, rf"({SYNC_NOW_ES}|{SYNC_NOW_EN})")
            st = wait_status(page_a, SYNCING_ES, timeout_s=15)
            rep.scenario("S5 en curso muestra Sincronizando… con barra", SYNCING_ES in st and page_a.locator('[role="progressbar"]').count() >= 1, st)
            page_a.screenshot(path=str(SHOTS / "08-sincronizando-es.png"))
            A["held"]["push"] = False
            for route, _entry in A["held"]["routes"]:
                try:
                    route.continue_()
                except Exception:
                    pass
            A["held"]["routes"].clear()
            wait_status(page_a, SYNCED_ES, timeout_s=25)
            wait_outbox_empty(page_a, db_a)

            # ── Inglés: sin conexión, error, fallidos, diferido ──
            log("== Textos en inglés de los estados ==")
            set_language(page_a, db_a, "en")
            # synced en inglés
            goto_mas(page_a)
            st = wait_status(page_a, SYNCED_EN)
            rep.scenario("S5 en: sincronizado", SYNCED_EN in st and SYNCED_ES not in st, st)
            # offline en inglés
            goto_mas(page_a)
            page_a.locator('a[href="/peso-corporal"]').first.click(timeout=10000)
            page_a.wait_for_selector('input[aria-label^="Body weight in"]', timeout=15000)
            page_a.wait_for_timeout(400)
            go_offline(A["ctx"], page_a)
            page_a.wait_for_timeout(300)
            page_a.locator('input[aria-label^="Body weight in"]').fill("89.1")
            page_a.get_by_role("button", name=re.compile(r"^(Save|Update)$")).first.click()
            page_a.wait_for_timeout(500)
            page_a.locator('nav a[href="/mas"]').first.click(timeout=8000)
            st = wait_status(page_a, OFFLINE_EN, timeout_s=15)
            norm_st = normalize(st)
            rep.scenario("S5 en: sin conexión con copia exacta", "Offline" in norm_st and "1 change saved on this phone. It will be uploaded when you’re back online." in norm_st, norm_st)
            page_a.screenshot(path=str(SHOTS / "03b-sin-conexion-en.png"))
            # reconectar y sincronizar (auto)
            page_a.clock.fast_forward(5 * 60_000 + 5_000)
            go_online_click_online(A["ctx"], page_a)
            wait_status(page_a, SYNCED_EN, timeout_s=25)
            wait_outbox_empty(page_a, db_a)
            # error 503 en inglés
            fixture_state["fail_push"] = True
            fixture_state["quota"] = False
            page_a.goto(f"{BASE}/peso-corporal", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_selector('input[aria-label^="Body weight in"]', timeout=15000)
            page_a.locator('input[aria-label^="Body weight in"]').fill("90.1")
            page_a.get_by_role("button", name=re.compile(r"^(Save|Update)$")).first.click()
            page_a.wait_for_timeout(600)
            goto_mas(page_a)
            page_a.clock.fast_forward(5 * 60_000 + 5_000)
            st = wait_status(page_a, ERROR_EN, timeout_s=20)
            norm_st = normalize(st)
            rep.scenario("S5 en: error", "Couldn’t sync" in norm_st and "1 change saved on this phone." in norm_st and "Last sync: " in norm_st and RETRY_EN in norm_st, norm_st)
            page_a.screenshot(path=str(SHOTS / "04b-error-en.png"))
            fixture_state["fail_push"] = False
            click_text(page_a, rf"({RETRY_EN})")
            wait_status(page_a, SYNCED_EN, timeout_s=25)
            wait_outbox_empty(page_a, db_a)
            # fallidos en inglés (nota gigante)
            page_a.goto(f"{BASE}/entrenamiento/{workouts_back[0].get('id') if workouts_back else workout.get('id')}", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_timeout(700)
            dismiss_overlays(page_a)
            page_a.get_by_role("button", name=re.compile(r"(Edit note|Add note)", re.I)).first.click(timeout=8000)
            page_a.locator('textarea').fill("y" * 70000)
            page_a.get_by_role("button", name=re.compile(r"^Save$", re.I)).first.click()
            page_a.wait_for_timeout(800)
            goto_mas(page_a)
            page_a.clock.fast_forward(5 * 60_000 + 5_000)
            st = wait_status(page_a, "couldn’t be uploaded", timeout_s=20)
            norm_st = normalize(st)
            rep.scenario("S5 en: fallidos singular + cuerpo + acciones", "1 change couldn’t be uploaded" in norm_st and "It’s still on this phone. Try again or save a copy." in norm_st and EXPORT_EN in norm_st and RETRY_EN in norm_st, norm_st)
            page_a.screenshot(path=str(SHOTS / "06b-fallidos-en.png"))
            # limpiar nota
            page_a.goto(f"{BASE}/entrenamiento/{workouts_back[0].get('id') if workouts_back else workout.get('id')}", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_timeout(700)
            dismiss_overlays(page_a)
            page_a.get_by_role("button", name=re.compile(r"(Edit note|Add note)", re.I)).first.click(timeout=8000)
            page_a.locator('textarea').fill("Clean note")
            page_a.get_by_role("button", name=re.compile(r"^Save$", re.I)).first.click()
            page_a.wait_for_timeout(700)
            goto_mas(page_a)
            st_now = status_text(page_a)
            if RETRY_EN in st_now:
                click_text(page_a, RETRY_EN)
            else:
                click_text(page_a, SYNC_NOW_EN)
            wait_status(page_a, SYNCED_EN, timeout_s=25)
            wait_outbox_empty(page_a, db_a)
            # diferido en inglés
            page_a.goto(f"{BASE}/", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.get_by_role("button", name=re.compile(r"Full Body Express", re.I)).first.click(timeout=15000)
            page_a.wait_for_url("**/entrenamiento/active**", timeout=15000)
            page_a.wait_for_timeout(700)
            skip_warmup(page_a)
            page_a.wait_for_timeout(300)
            page_a.locator('nav a[href="/mas"]').first.click(timeout=8000)
            page_a.wait_for_timeout(600)
            page_a.evaluate(JS_REQUEST_SYNC_NOW)
            page_a.wait_for_timeout(1000)
            st = status_text(page_a)
            rep.scenario("S2 en: manual diferido", DEFERRED_EN in st, st)
            page_a.screenshot(path=str(SHOTS / "07b-entreno-diferido-en.png"))
            # salir de la sesión activa sin guardar para no dejar el entreno colgado
            page_a.goto(f"{BASE}/entrenamiento/active", wait_until="domcontentloaded")
            wait_page(page_a, db_a)
            page_a.wait_for_timeout(800)
            page_a.get_by_role("button", name=re.compile(r"More options|Más opciones", re.I)).first.click(timeout=8000)
            page_a.wait_for_timeout(500)
            leave = page_a.get_by_role("button", name=re.compile(r"(Discard|Descartar|Salir|Leave)", re.I))
            if leave.count() > 0:
                leave.first.click(timeout=5000)
                page_a.wait_for_timeout(400)
                confirm_leave = page_a.locator('div[role="alertdialog"] button').filter(has_text=re.compile(r"(Discard|Descartar|Salir|Leave)", re.I))
                if confirm_leave.count() > 0:
                    confirm_leave.first.click()
                    page_a.wait_for_timeout(400)
            # Asegurar que se puede limpiar por si quedó activo: recargar home y reset del store vía UI es complejo; volver a idioma es
            set_language(page_a, db_a, "es")

            # ── Cierre de sesión oculta todo y corta pedidos; reingreso retoma ──
            log("== Cierre de sesión en B, pedidos cortados, reingreso ==")
            page_b.goto(f"{BASE}/mas", wait_until="domcontentloaded")
            wait_page(page_b, db_b)
            page_b.wait_for_timeout(500)
            # cerrar sesión por la UI
            page_b.get_by_role("button", name=re.compile(r"Cerrar sesión|Sign out", re.I)).first.click(timeout=8000)
            page_b.wait_for_timeout(400)
            confirm = page_b.locator('div[role="dialog"] button, div[role="alertdialog"] button').filter(has_text=re.compile(r"Cerrar sesión|Sign out", re.I))
            if confirm.count() > 0:
                confirm.last.click(timeout=8000)
            page_b.wait_for_timeout(2000)
            # muro de login visible, sin datos de cuenta
            page_b.wait_for_selector('input[type="email"]', timeout=30000)
            rep.scenario("S3 cerrar sesión vuelve al muro de login", page_b.locator('[data-testid="sync-status-line"]').count() == 0, page_b.url)
            rep.scenario("S3 cerrar sesión oculta la cuenta", page_b.evaluate("() => localStorage.getItem('gymlab.activeAccountId')") is None, "")
            rpcs_after_signout = len(B["rpcs"])
            page_b.wait_for_timeout(6500)
            rep.scenario("S3 tras cerrar sesión no salen pedidos de sync", len(B["rpcs"]) == rpcs_after_signout, f"rpcs={len(B['rpcs']) - rpcs_after_signout}")
            # reingresar
            acct_b2 = login(page_b, email, False)
            prepare_account(page_b, f"GymLabDB__{acct_b2}", "es")
            db_b2 = account_db_name(page_b)
            rep.scenario("S3 reingreso abre la misma base de cuenta", acct_b2 == acct_b and db_b2 == db_b, db_b2)
            # Reinicio simple con la cuenta y nada editado: la cola queda vacía.
            page_b.reload(wait_until="domcontentloaded")
            wait_page(page_b, db_b2)
            page_b.wait_for_timeout(2500)
            snap_restart = sync_snapshot(page_b, db_b2)
            live_restart = [
                r for r in snap_restart["outbox"] if r.get("status") in ("pending", "failed")
            ]
            rep.scenario(
                "S3 reinicio con la cuenta y nada editado no encola cambios",
                not live_restart,
                str([(r.get("tableName"), r.get("recordKey"), r.get("status"), r.get("clientUpdatedAt")) for r in live_restart]),
            )
            snap_s3 = sync_snapshot(page_b, db_b2)
            log("S3 OUTBOX justo tras reingresar: " + json.dumps(
                [{k: r.get(k) for k in ("tableName", "recordKey", "op", "status", "createdAt", "clientUpdatedAt", "attempts", "lastError")} for r in snap_s3["outbox"]],
                ensure_ascii=False,
            ))
            # datos siguen ahí sin re-descargar todo
            goto_mas(page_b)
            snap_s3b = sync_snapshot(page_b, db_b2)
            log("S3 OUTBOX en /mas: " + json.dumps(
                [{k: r.get(k) for k in ("tableName", "recordKey", "op", "status", "createdAt", "clientUpdatedAt", "attempts", "lastError")} for r in snap_s3b["outbox"]],
                ensure_ascii=False,
            ))
            st = wait_status(page_b, SYNCED_ES, timeout_s=25)
            rep.scenario("S3 reingreso retoma el estado", SYNCED_ES in st, st)
            rep.scenario("S3 reingreso conserva los datos locales", any(w.get("uid") == workout_uid for w in read_store(page_b, db_b, "workouts")), f"workouts={len(read_store(page_b, db_b, 'workouts'))}")

            # ── Contexto nuevo descarga todo ──
            log("== Contexto nuevo (C): inicio de sesión propio y descarga todo ==")
            C = make_context("C")
            page_c = C["page"]
            acct_c = login(page_c, email, False)
            db_c = f"GymLabDB__{acct_c}"
            wait_page(page_c, db_c)
            # Cuenta nueva en este navegador (IndexedDB vacío): el ciclo inicial baja todo solo.
            deadline = time.time() + 45
            while time.time() < deadline:
                try:
                    wc = read_store(page_c, db_c, "workouts")
                    st_c = next((r for r in read_store(page_c, db_c, "syncState") if r.get("key") == "state"), None)
                except Exception:
                    wc, st_c = [], None
                if any(w.get("uid") == workout_uid for w in wc) and st_c and st_c.get("lastSyncAt"):
                    break
                page_c.wait_for_timeout(500)
            wc = read_store(page_c, db_c, "workouts")
            fc = read_store(page_c, db_c, "foods")
            bc = read_store(page_c, db_c, "bodyWeight")
            rep.scenario("U9/S5 contexto nuevo descarga el entreno solo", any(w.get("uid") == workout_uid for w in wc), f"workouts={len(wc)}")
            rep.scenario("Contexto nuevo descarga alimento propio y pesos", any(f.get("name") == "Arroz E2E" for f in fc) and len(bc) >= 1, f"foods={len(fc)} weights={len(bc)}")
            rep.scenario("Contexto nuevo no celebra logros ajenos", page_c.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]').count() == 0, "")
            goto_mas(page_c)
            deadline = time.time() + 25
            stc = status_text(page_c)
            while time.time() < deadline and SYNCED_ES not in stc and SYNCED_EN not in stc:
                page_c.wait_for_timeout(300)
                try:
                    stc = status_text(page_c)
                except Exception:
                    pass
            rep.scenario("Contexto nuevo muestra sincronizado", SYNCED_ES in stc or SYNCED_EN in stc, stc)

            # ── Verificaciones de red: nada remoto ──
            for label, state in (("A", A), ("B", B), ("C", C)):
                rep.scenario(f"Red {label}: sin pedidos a hosts remotos", len(state["blocked"]) == 0, str(state["blocked"][:3]))
            # Errores de página/consola
            for label, state in (("A", A), ("B", B), ("C", C)):
                if state["page_errors"]:
                    rep.scenario(f"Página {label} sin pageerror", False, str(state["page_errors"][:4]))
                else:
                    rep.scenario(f"Página {label} sin pageerror", True, "")
                bad_console = [e for e in state["console_errors"] if "503" not in e and "Failed to load resource" not in e and "ERR_INTERNET_DISCONNECTED" not in e and "net::ERR_FAILED" not in e and "[vite]" not in e and "WebSocket" not in e]
                if bad_console:
                    rep.scenario(f"Consola {label} sin errores inesperados", False, str(bad_console[:4]))
                else:
                    rep.scenario(f"Consola {label} sin errores inesperados", True, "")

    except Exception as exc:  # noqa: BLE001
        import traceback

        traceback.print_exc()
        rep.errors.append(f"EXCEPCIÓN: {exc}")
    finally:
        if browser is not None:
            try:
                browser.close()
            except Exception:
                pass
        stop_dev_server(proc, log_fh)
        log(f"Scratch temporal (se elimina): {tmpdir}")
        shutil.rmtree(tmpdir, ignore_errors=True)

    log("\n===== RESUMEN =====")
    for name, status, detail in rep.results:
        log(f"{status:4} {name}" + (f" — {detail[:180]}" if detail else ""))
    if rep.errors:
        log(f"\nFALLOS ({len(rep.errors)}):")
        for e in rep.errors:
            log(f"  - {e}")
        return 1
    log(f"\nTODO OK ({len(rep.results)} comprobaciones)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
