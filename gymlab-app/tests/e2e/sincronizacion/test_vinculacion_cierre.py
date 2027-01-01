# Propósito: F150 U7 T3 (S1, S4–S10) — cerrar la app a la fuerza (perfil persistente de Chromium) y reabrir en cada fase del vínculo: sonda retenida, copia (CPU ralentizada + vigilancia del diario), unión, justo después de vincular y a mitad de la primera subida; nunca pierde ni duplica y termina bien.
# Cubre: F150 U7 T3 (S8, S10) · Ejecutar: export PLAYWRIGHT_BROWSERS_PATH='C:\Users\Yves De Faria\AppData\Local\ms-playwright'; python tests/e2e/sincronizacion/test_vinculacion_cierre.py (se saltea si el stack local no está corriendo)
"""Cierre y reapertura del navegador en cada fase del vínculo (parte 2)."""
import json
import os
import re
import shutil
import sys
import tempfile
import time
import traceback
from pathlib import Path

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))  # tests/e2e
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", r"C:\Users\Yves De Faria\AppData\Local\ms-playwright")

from playwright.sync_api import sync_playwright  # noqa: E402

from sincronizacion.link_e2e_lib import (  # noqa: E402
    BASE,
    BASE_PORT,
    Reporter,
    after_link_reload,
    assert_behind_sheet,
    assert_no_onboarding,
    blank_page,
    dump,
    journal_get,
    journal_list,
    log,
    login,
    make_device,
    new_email,
    port_free,
    read_stack_env,
    read_store,
    seed,
    sheet_text,
    stack_up,
    start_dev_server,
    status_text,
    stop_dev_server,
    sync_snapshot,
    wait_http,
    wait_link_finished,
    wait_page,
    wait_sheet,
    wait_until,
)

DRAFTS = {"gymlab-goals": '{"goals":{"1":120}}', "gymlab-equipment": '{"selected":["mancuernas"]}'}


def small_seed(dev):
    seed(dev, workouts=6, weight_rows=[{"localDate": "2026-12-01", "weightKg": 80, "updatedAt": "2026-12-01T08:00:00.000Z"}], meals=4, photos=1, routines=1, drafts=DRAFTS, language="es")


def check_final(rep, label, page, account_id, expected_workouts=6):
    db_name = f"GymLabDB__{account_id}"
    wait_page(page, db_name, timeout_ms=90000)
    d = dump(page, db_name)
    anon = dump(page, "GymLabDB")
    journal = journal_get(page, account_id)
    ok = (
        d["counts"].get("workouts") == expected_workouts
        and d["counts"].get("workoutSets") == expected_workouts * 3
        and d["counts"].get("mealEntries") == 4
        and d["counts"].get("progressPhotos") == 1
        and d["counts"].get("bodyWeight") == 1
        and d["counts"].get("routines") == 1
        and sum(anon["counts"].values()) == 0
        and (journal or {}).get("phase") == "done"
        and page.evaluate("() => localStorage.getItem('gymlab.legacyLinked')") == "1"
        and page.evaluate("() => localStorage.getItem('gymlab-goals')") is None
        and any(r.get("key") == "clientStorage:gymlab-goals" for r in read_store(page, db_name, "syncState"))
    )
    if ok:
        assert_no_onboarding(page, f"{label} tras terminar")
    rep.scenario(f"{label}: datos exactos sin duplicar, anónima vacía, marca y claves en la cuenta", ok, f"counts={d['counts']} anon={sum(anon['counts'].values())} journal={(journal or {}).get('phase')}")
    return db_name


def crash_probing(pw, browser, rep):
    profile = Path(tempfile.mkdtemp(prefix="gymlab-crash-probing-"))
    try:
        email = new_email()
        dev = make_device(pw, browser, "crash-probing", persistent_dir=str(profile), probe="hold")
        page = dev["page"]
        small_seed(dev)
        login(page, email, True, True)
        wait_until(lambda: journal_list(page) and journal_list(page)[0]["phase"] == "probing" and dev["state"]["held"]["probe"], timeout_s=30, label="diario probing con sonda retenida")
        acct = journal_list(page)[0]["accountId"]
        before = dump(page, "GymLabDB")
        dev["ctx"].close()
        dev = make_device(pw, browser, "crash-probing-reopen", persistent_dir=str(profile), probe="pass")
        page = dev["page"]
        page.goto(BASE + "/", wait_until="domcontentloaded", timeout=60000)
        wait_sheet(page, "¿Guardar los datos de este teléfono en tu cuenta?")
        assert_behind_sheet(page, "own", "reabrir en la sonda")
        mid = dump(page, "GymLabDB")
        rep.scenario("cierre en la sonda: al reabrir sigue todo intacto y vuelve a preguntar", before["tables"] == mid["tables"] and before["local"] == mid["local"], "")
        page.get_by_role("button", name="Guardar en mi cuenta").click()
        acct2, db_name = after_link_reload(page)
        wait_link_finished(page, acct2)
        check_final(rep, "cierre en la sonda", page, acct2)
        dev["ctx"].close()
    finally:
        shutil.rmtree(profile, ignore_errors=True)


def crash_local_phase(pw, browser, rep, label, targets, rate=14):
    profile = Path(tempfile.mkdtemp(prefix=f"gymlab-crash-{label}-"))
    try:
        email = new_email()
        dev = make_device(pw, browser, f"crash-{label}", persistent_dir=str(profile))
        page = dev["page"]
        small_seed(dev)
        login(page, email, True, True)
        wait_sheet(page, "¿Guardar los datos de este teléfono en tu cuenta?")
        acct = journal_list(page)[0]["accountId"]
        cdp = dev["ctx"].new_cdp_session(page)
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": rate})
        watcher = blank_page(dev["ctx"])
        page.get_by_role("button", name="Guardar en mi cuenta").click()
        observed = None
        deadline = time.time() + 40
        while time.time() < deadline:
            j = journal_get(watcher, acct)
            if j and j.get("decision") == "save" and j.get("phase") in targets:
                observed = j["phase"]
                break
            time.sleep(0.015)
        dev["ctx"].close()
        rep.scenario(f"cierre en {label}: se observó la fase {label} en el diario", observed in targets, f"observada={observed} objetivo={targets}")
        # Reabrir el mismo perfil sin ralentizar: el motor retoma desde el diario.
        dev = make_device(pw, browser, f"crash-{label}-reopen", persistent_dir=str(profile))
        page = dev["page"]
        page.goto(BASE + "/", wait_until="domcontentloaded", timeout=60000)
        wait_page(page, f"GymLabDB__{acct}", timeout_ms=90000)
        assert_no_onboarding(page, f"reabrir en {label}")
        try:
            wait_link_finished(page, acct, timeout_s=75)
        except AssertionError as exc:
            j = journal_get(page, acct)
            snap = sync_snapshot(page, f"GymLabDB__{acct}")
            raise AssertionError(
                f"{exc} | journal={json.dumps(j, ensure_ascii=False)[:1800]} "
                f"state={json.dumps(snap.get('state'), ensure_ascii=False)[:900]} "
                f"outbox={len(snap.get('outbox') or [])} pageerrors={dev['state']['errors'][:4]} "
                f"url={page.url} status={status_text(page)!r}"
            ) from exc
        check_final(rep, f"cierre en {label}", page, acct)
        dev["ctx"].close()
    finally:
        shutil.rmtree(profile, ignore_errors=True)


def crash_mid_upload(pw, browser, rep):
    profile = Path(tempfile.mkdtemp(prefix="gymlab-crash-upload-"))
    try:
        email = new_email()
        dev = make_device(pw, browser, "crash-upload", persistent_dir=str(profile), push="hold")
        page = dev["page"]
        small_seed(dev)
        login(page, email, True, True)
        wait_sheet(page, "¿Guardar los datos de este teléfono en tu cuenta?")
        acct = journal_list(page)[0]["accountId"]
        page.get_by_role("button", name="Guardar en mi cuenta").click()
        page.wait_for_url("**/mas**", timeout=30000)
        db_name = f"GymLabDB__{acct}"
        wait_page(page, db_name, timeout_ms=120000)
        wait_until(lambda: "Subiendo tus datos" in status_text(page), timeout_s=45, label="subiendo")
        wait_until(lambda: dev["state"]["held"]["push"] and (journal_get(page, acct).get("upload") or {}).get("enqueuedAt"), timeout_s=45, label="primer envío retenido")
        before_close = dump(page, db_name)
        rep.scenario("a mitad de subida: la cuenta ya tiene los datos y la cola está pendiente", before_close["counts"].get("workouts") == 6 and len([r for r in read_store(page, db_name, "syncOutbox") if r.get("status") == "pending"]) > 0, "")
        dev["ctx"].close()
        # Reabrir con el servidor sano: el programador despierta al vencer el lease del
        # ciclo muerto (<=60 s) y la subida se reanuda sola.
        dev = make_device(pw, browser, "crash-upload-reopen", persistent_dir=str(profile), push="pass")
        page = dev["page"]
        page.goto(BASE + "/", wait_until="domcontentloaded", timeout=60000)
        wait_page(page, db_name, timeout_ms=90000)
        assert_no_onboarding(page, "reabrir a mitad de subida")
        try:
            wait_link_finished(page, acct, timeout_s=95)
        except AssertionError as exc:
            j = journal_get(page, acct)
            snap = sync_snapshot(page, db_name)
            rows = read_store(page, db_name, "syncState")
            lock = next((r for r in rows if r.get("key") == "lock"), None)
            progress = next((r for r in rows if r.get("key") == "bootstrapProgress"), None)
            state = next((r for r in rows if r.get("key") == "state"), None)
            try:
                diag = page.evaluate("""async () => {
                  const { getSyncControllerSnapshot } = await import('/src/data/sync/statusBus.ts');
                  return {
                    controller: getSyncControllerSnapshot(),
                    active: localStorage.getItem('gymlab.activeAccountId'),
                    session: Object.keys(localStorage).filter((k) => k.startsWith('sb-') && k.includes('auth-token')).length,
                    vis: document.visibilityState,
                    online: navigator.onLine,
                    body: document.body.innerText.slice(0, 180),
                  };
                }""")
            except Exception as diag_exc:
                diag = f"diag-error:{diag_exc}"
            raise AssertionError(
                f"{exc} | journal={json.dumps(j, ensure_ascii=False)[:1400]} "
                f"diag={json.dumps(diag, ensure_ascii=False)} "
                f"lock={json.dumps(lock, ensure_ascii=False)} "
                f"state={json.dumps(state, ensure_ascii=False)[:600]} "
                f"progress={json.dumps(progress, ensure_ascii=False)[:400]} "
                f"outbox={len(snap.get('outbox') or [])} pending={len([r for r in (snap.get('outbox') or []) if r.get('status') in ('pending', 'failed')])} "
                f"pageerrors={dev['state']['errors'][:4]} url={page.url} status={status_text(page)!r} "
                f"rpcs={len(dev['state']['rpcs'])}"
            ) from exc
        check_final(rep, "cierre a mitad de subida", page, acct)
        dev["ctx"].close()
    finally:
        shutil.rmtree(profile, ignore_errors=True)


def main():
    if not stack_up():
        log("SKIP: Supabase local no está corriendo en 127.0.0.1:54321.")
        return 0
    if not port_free(BASE_PORT):
        log(f"FALLO: puerto {BASE_PORT} ocupado.")
        return 1
    supabase_url, anon_key = read_stack_env()
    tmpdir = Path(tempfile.mkdtemp(prefix="gymlab-link-cierre-"))
    proc = log_fh = None
    rep = Reporter()
    only = os.environ.get("ONLY", "")
    scenarios = [
        ("probing", "cierre en la sonda", lambda pw, browser: crash_probing(pw, browser, rep)),
        ("copying", "cierre en la copia", lambda pw, browser: crash_local_phase(pw, browser, rep, "copia", ("copying",))),
        ("merging", "cierre en la unión", lambda pw, browser: crash_local_phase(pw, browser, rep, "unión", ("merging",))),
        ("linked", "cierre justo tras vincular", lambda pw, browser: crash_local_phase(pw, browser, rep, "vinculado", ("linked", "emptied"))),
        ("upload", "cierre a mitad de subida", lambda pw, browser: crash_mid_upload(pw, browser, rep)),
    ]
    try:
        proc, log_fh = start_dev_server(supabase_url, anon_key, tmpdir / "vite.log")
        if not wait_http(BASE, timeout=120):
            raise RuntimeError(f"Vite no respondió; log en {tmpdir / 'vite.log'}")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            for key, name, fn in scenarios:
                if only and key not in only.split(","):
                    continue
                log(f"== {name} ==")
                try:
                    fn(pw, browser)
                except Exception as exc:
                    rep.scenario(name, False, f"{type(exc).__name__}: {exc}")
                    log(traceback.format_exc())
            browser.close()
    finally:
        stop_dev_server(proc, log_fh)
    log("")
    ok = len([r for r in rep.results if r[1] == "OK"])
    log(f"RESULTADO: {ok} OK, {len(rep.errors)} fallos de {len(rep.results)} comprobaciones")
    for err in rep.errors:
        log(f"  - {err}")
    return 1 if rep.errors else 0


if __name__ == "__main__":
    sys.exit(main())
