# Propósito: F150 U7 T3 (S2–S7, S10, S12) — «Usar solo los de la cuenta» y recuperar la copia descargada (datos, foto y claves de navegador) por el restaurador existente; edición durante la primera subida que también se sube; capturas 390 px de los estados restantes en es/en (comprobando, guardando, descargando, subiendo en inglés, sin conexión, servidor, copia fallida, unión fallida, reconectar).
# Cubre: F150 U7 T3 (S3, S5–S7, S10, S12) · Ejecutar: export PLAYWRIGHT_BROWSERS_PATH='C:\Users\Yves De Faria\AppData\Local\ms-playwright'; python tests/e2e/sincronizacion/test_vinculacion_copia.py (se saltea si el stack local no está corriendo)
"""Copia previa al vínculo, edición durante la subida y capturas de estados (parte 3)."""
import json
import os
import re
import sys
import tempfile
import time
import traceback
from datetime import datetime, timezone
from pathlib import Path

HERE = Path(__file__).resolve()
sys.path.insert(0, str(HERE.parents[1]))  # tests/e2e
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", r"C:\Users\Yves De Faria\AppData\Local\ms-playwright")

from playwright.sync_api import sync_playwright  # noqa: E402

from sincronizacion.link_e2e_lib import (  # noqa: E402
    BASE,
    BASE_PORT,
    SHOTS,
    Reporter,
    add_weight_via_repo,
    after_link_reload,
    assert_behind_sheet,
    assert_no_onboarding,
    blank_page,
    dismiss_achievements,
    dismiss_blocking_dialogs,
    dismiss_onboarding,
    download_link_copy,
    dump,
    goto_mas,
    journal_get,
    journal_list,
    journal_put,
    log,
    login,
    make_device,
    new_email,
    open_mas_via_tab,
    port_free,
    read_stack_env,
    read_store,
    release_held,
    seed,
    seed_settings_only,
    set_meta_language,
    sheet_text,
    sheet_title,
    stack_up,
    start_dev_server,
    status_text,
    stop_dev_server,
    switch_language,
    sync_snapshot,
    wait_account,
    wait_http,
    wait_link_finished,
    wait_outbox_empty,
    wait_page,
    wait_sheet,
    wait_status,
    wait_held,
    wait_until,
)

DRAFTS = {"gymlab-goals": '{"goals":{"1":77}}', "gymlab-equipment": '{"selected":["mancuernas"]}'}
OWNER = {}


def small_seed(dev, language="es", workouts=3, photos=1):
    seed(dev, workouts=workouts, weight_rows=[{"localDate": "2026-12-10", "weightKg": 81, "updatedAt": "2026-12-10T08:00:00.000Z"}], meals=2, photos=photos, routines=1, drafts=DRAFTS, language=language)


def scenario_account_only_and_restore(pw, browser, rep):
    email = new_email()
    OWNER["email"] = email
    owner = make_device(pw, browser, "owner")
    op = owner["page"]
    seed(owner, workouts=5, weight_rows=[{"localDate": "2026-12-05", "weightKg": 77, "updatedAt": "2026-12-05T08:00:00.000Z"}], meals=4, photos=0, routines=1, language="es")
    login(op, email, True, True)
    wait_sheet(op, "¿Guardar los datos de este teléfono en tu cuenta?")
    op.get_by_role("button", name="Guardar en mi cuenta").click()
    acct, db_owner = after_link_reload(op)
    wait_link_finished(op, acct)
    OWNER["acct"] = acct

    phone = make_device(pw, browser, "account-only")
    pp = phone["page"]
    seed(phone, workouts=2, weight_rows=[
        {"localDate": "2026-12-05", "weightKg": 90, "updatedAt": "2026-12-06T08:00:00.000Z"},
        {"localDate": "2026-12-06", "weightKg": 91, "updatedAt": "2026-12-06T08:00:00.000Z"},
    ], meals=1, photos=1, routines=2, drafts=DRAFTS, language="es")
    anon_before = dump(pp, "GymLabDB")
    login(pp, email, False, True)
    wait_sheet(pp, "Tu cuenta ya tiene datos")
    assert_behind_sheet(pp, "own", "hoja con datos antes de accountOnly")
    pp.locator('input[type="radio"][value="accountOnly"]').check()
    pp.get_by_role("button", name="Continuar").click()
    acct_p, db_phone = after_link_reload(pp)
    wait_until(lambda: (journal_get(pp, acct_p) or {}).get("phase") == "done", timeout_s=60, label="accountOnly done")
    assert_no_onboarding(pp, "tras accountOnly")
    pp.wait_for_timeout(1500)
    d = dump(pp, db_phone)
    journal = journal_get(pp, acct_p)
    rep.scenario("S3 usar solo los de la cuenta: quedan los 5 entrenos, 1 peso (77), 4 comidas y 1 rutina de la cuenta; ni fotos ni filas del teléfono", d["counts"].get("workouts") == 5 and d["counts"].get("bodyWeight") == 1 and "77" in (d["tables"].get("bodyWeight") or [""])[0] and d["counts"].get("mealEntries") == 4 and d["counts"].get("routines") == 1 and d["counts"].get("progressPhotos") == 0, str(d["counts"]))
    rep.scenario("S3 accountOnly sin unión ni primera subida (decisión y bootstrap 0)", journal.get("decision") == "accountOnly" and (journal.get("upload") or {}).get("total") == 0 and ((sync_snapshot(pp, db_phone).get("state") or {}).get("bootstrap") or {}).get("source") == "accountOnly", json.dumps(journal.get("upload")))
    anon_after = dump(pp, "GymLabDB")
    rep.scenario("S8 base anónima vacía, marca escrita y claves de navegador en la cuenta", sum(anon_after["counts"].values()) == 0 and pp.evaluate("() => localStorage.getItem('gymlab.legacyLinked')") == "1" and pp.evaluate("() => localStorage.getItem('gymlab-goals')") is None and any(r.get("key") == "clientStorage:gymlab-goals" for r in read_store(pp, db_phone, "syncState")), str(anon_after["counts"]))
    # Copia previa al vínculo: descargar, comprobar contenido, borrar con confirmación
    dest, saved = download_link_copy(pp)
    rep.scenario("S5 la copia descargada tiene los datos del teléfono, la foto y las claves de navegador", len(saved.get("tables", {}).get("workouts", [])) == 2 and len(saved.get("tables", {}).get("bodyWeight", [])) == 2 and len(saved.get("tables", {}).get("progressPhotos", [])) == 1 and any(r.get("key") == "gymlab-goals" for r in saved.get("tables", {}).get("__browserStorage", [])) and saved.get("tables", {}).get("progressPhotos", [{}])[0].get("frontUri") == "data:image/png;base64,iVBORw0KGgo=", str(list(saved.get("tables", {}).keys())[:6]))
    pp.get_by_role("button", name=re.compile(r"^(Borrar|Delete)$")).first.click(timeout=8000)
    pp.wait_for_timeout(400)
    rep.scenario("S5 borrar la copia pide confirmación", pp.locator('[role="alertdialog"]').count() == 1 and "¿Borrar la copia?" in pp.locator('[role="alertdialog"]').inner_text(), "")
    pp.locator('[role="alertdialog"] button').filter(has_text="Borrar copia").click()
    wait_until(lambda: pp.locator('p', has_text="Copia previa al vínculo").count() == 0, timeout_s=10, label="copia borrada")
    rep.scenario("S5 la copia borrada desaparece de Ajustes", pp.locator('p', has_text="Copia previa al vínculo").count() == 0, "")
    # Restaurar por el restaurador existente (Sobrescribir): vuelven datos, foto y claves
    pp.locator('#backup-file-input').set_input_files(str(dest))
    pp.wait_for_timeout(600)
    overwrite = pp.get_by_role("button", name=re.compile(r"(Sobrescribir|Overwrite)", re.I))
    overwrite.first.click(timeout=10000)
    deadline = time.time() + 45
    while time.time() < deadline:
        try:
            if dump(pp, db_phone)["counts"].get("workouts") == 2 and dump(pp, db_phone)["counts"].get("progressPhotos") == 1:
                break
        except Exception:
            pass
        pp.wait_for_timeout(500)
    pp.wait_for_timeout(1800)
    restored = dump(pp, db_phone)
    rep.scenario("S5 restaurar la copia devuelve los datos, la foto y el peso del teléfono", restored["counts"].get("workouts") == 2 and restored["counts"].get("bodyWeight") == 2 and restored["counts"].get("progressPhotos") == 1 and restored["counts"].get("routines") == 2, str(restored["counts"]))
    goals_back = pp.evaluate("() => localStorage.getItem('gymlab-goals')")
    equipment_back = pp.evaluate("() => localStorage.getItem('gymlab-equipment')")
    rep.scenario("S5 restaurar la copia devuelve las claves de navegador del usuario", goals_back == '{"goals":{"1":77}}' and equipment_back is not None, f"goals={goals_back} equipment={equipment_back}")
    rep.scenario("S5 el restaurador no deja mensaje de error", "No se pudo restaurar" not in pp.inner_text("body") and "Couldn’t restore" not in pp.inner_text("body"), "")
    owner["ctx"].close()
    phone["ctx"].close()


def scenario_edit_during_upload(pw, browser, rep):
    dev = make_device(pw, browser, "edit-upload", push="hold")
    page = dev["page"]
    email = new_email()
    seed(dev, workouts=20, weight_rows=[{"localDate": "2026-12-01", "weightKg": 80, "updatedAt": "2026-12-01T08:00:00.000Z"}], meals=4, photos=1, routines=1, language="en")
    login(page, email, True, True)
    wait_sheet(page, "Save this phone’s data to your account?")
    page.get_by_role("button", name="Save to my account").click()
    acct, db_name = after_link_reload(page)
    wait_status(page, "Uploading your data", timeout_s=45)
    assert_no_onboarding(page, "subiendo en inglés")
    wait_held(page, dev, "push", timeout_s=45, label="primer envío retenido", ready=lambda: (journal_get(page, acct).get("upload") or {}).get("enqueuedAt"))
    total_upload = (journal_get(page, acct).get("upload") or {}).get("total")
    dismiss_achievements(page)
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "14-subiendo-linea-en.png"))
    _count = page.locator('[data-testid="link-upload-count"]').first.inner_text()
    rep.scenario("S10 subida en inglés: «Uploading your data» con contador y barra", "Uploading your data" in status_text(page) and page.locator('[role="progressbar"]').count() == 1 and _count.startswith("0 of "), f"{status_text(page)} | {_count}")
    # Edición real mientras sube (repositorio de la app: encola su outbox)
    add_weight_via_repo(page, "2026-12-29", 93.5)
    wait_until(lambda: any(r.get("tableName") == "bodyWeight" and str(r.get("recordKey")) == "2026-12-29" for r in read_store(page, db_name, "syncOutbox")), timeout_s=10, label="edición encolada")
    dev["state"]["push"] = "pass"
    for _ in range(40):
        release_held(dev, "push")
        page.wait_for_timeout(250)
        snap = sync_snapshot(page, db_name)
        if (journal_get(page, acct) or {}).get("phase") == "done" and not [r for r in snap["outbox"] if r.get("status") in ("pending", "failed")]:
            break
    wait_until(lambda: (journal_get(page, acct) or {}).get("phase") == "done", timeout_s=60, label="subida con edición completa")
    page.wait_for_timeout(1200)
    mine = dump(page, db_name)
    rep.scenario("S10 la edición hecha mientras sube queda en la cuenta", mine["counts"].get("workouts") == 20 and any('"2026-12-29"' in w and "93.5" in w for w in mine["tables"].get("bodyWeight") or []), str(mine["counts"]))
    # Y también llegó al servidor: un teléfono nuevo la descarga
    fresh = make_device(pw, browser, "edit-fresh")
    fp = fresh["page"]
    login(fp, email, False, False)
    acct_f = wait_account(fp, timeout_s=60)
    db_f = f"GymLabDB__{acct_f}"
    wait_page(fp, db_f, timeout_ms=120000)
    assert_no_onboarding(fp, "teléfono nuevo tras edición")
    wait_until(lambda: len(read_store(fp, db_f, "workouts")) == 20 and any('"2026-12-29"' in json.dumps(w) and "93.5" in json.dumps(w) for w in read_store(fp, db_f, "bodyWeight")), timeout_s=60, label="teléfono nuevo ve la edición")
    rep.scenario("S10 la edición durante la subida también sube al servidor (la ve un teléfono nuevo)", True, f"total={total_upload}")
    fresh["ctx"].close()
    dev["ctx"].close()


def read_journal_any(page):
    lst = journal_list(page)
    return lst[0] if lst else None


def scenario_screenshots(pw, browser, rep):
    owner_email = OWNER.get("email")
    # (1) Comprobando la cuenta (sonda retenida), es/en
    dev = make_device(pw, browser, "shot-probing", probe="hold")
    page = dev["page"]
    small_seed(dev)
    login(page, new_email(), True, True)
    wait_sheet(page, ("Comprobando tu cuenta…",))
    assert_behind_sheet(page, "own", "comprobando es")
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "05-comprobando-es.png"))
    rep.scenario("estado comprobando (es)", "Comprobando tu cuenta…" in sheet_text(page) and "Un momento." in sheet_text(page), sheet_text(page))
    dev["state"]["held"]["probe"].clear()
    switch_language(page, "GymLabDB", "en")
    wait_sheet(page, ("Checking your account…",))
    assert_behind_sheet(page, "own", "comprobando en")
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "06-comprobando-en.png"))
    rep.scenario("estado comprobando (en)", "Checking your account…" in sheet_text(page) and "One moment." in sheet_text(page), sheet_text(page))
    dev["ctx"].close()

    # (2) Sin conexión al sondear (abortando la sonda) y error del servidor en inglés
    dev = make_device(pw, browser, "shot-offline", probe="abort")
    page = dev["page"]
    small_seed(dev)
    login(page, new_email(), True, True)
    wait_sheet(page, "Hace falta conexión")
    assert_behind_sheet(page, "own", "sin conexión sonda es")
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "16-sin-conexion-sonda-es.png"))
    rep.scenario("estado sin conexión al sondear (es)", "Sin conexión no se puede comprobar tu cuenta. Tus datos siguen en este teléfono, igual que antes." in sheet_text(page), sheet_text(page))
    dev["state"]["probe"] = "fail503"
    switch_language(page, "GymLabDB", "en")
    wait_sheet(page, ("You need a connection", "The server didn’t respond"))
    if "The server didn’t respond" not in sheet_text(page):
        page.get_by_role("button", name=re.compile(r"(Try again|Reintentar|Retry)", re.I)).first.click(timeout=8000)
        wait_sheet(page, "The server didn’t respond")
    assert_behind_sheet(page, "own", "error servidor en")
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "20-error-servidor-en.png"))
    rep.scenario("estado error del servidor al sondear (en)", "The server didn’t respond" in sheet_text(page) and "Your data stays on this phone, just as before." in sheet_text(page), sheet_text(page))
    # Sin conexión al sondear en inglés y sin conexión al decidir en inglés
    dev["state"]["probe"] = "abort"
    page.get_by_role("button", name=re.compile(r"(Try again|Retry)", re.I)).first.click(timeout=8000)
    wait_sheet(page, "You need a connection")
    assert_behind_sheet(page, "own", "sin conexión sonda en")
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "16-sin-conexion-sonda-en.png"))
    rep.scenario("estado sin conexión al sondear (en)", "Without a connection your account can’t be checked." in sheet_text(page), sheet_text(page))
    dev["state"]["probe"] = "pass"
    page.get_by_role("button", name=re.compile(r"(Try again|Retry)", re.I)).first.click(timeout=8000)
    wait_sheet(page, "Save this phone’s data to your account?")
    dev["ctx"].set_offline(True)
    page.get_by_role("button", name="Save to my account").click()
    wait_sheet(page, "You need a connection")
    assert_behind_sheet(page, "own", "sin conexión decidir en")
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "18-sin-conexion-decidir-en.png"))
    rep.scenario("estado sin conexión al decidir (en)", "A connection is needed to continue. Everything stays as before." in sheet_text(page), sheet_text(page))
    dev["ctx"].set_offline(False)
    dev["ctx"].close()

    # (3) Guardando tus datos en tu cuenta (copia/unión), es/en — con CPU ralentizada y diario vigilado
    for lang, shot in (("es", "07-guardando-es.png"), ("en", "08-guardando-en.png")):
        dev = make_device(pw, browser, f"shot-working-{lang}")
        page = dev["page"]
        seed(dev, workouts=12, weight_rows=[], meals=2, photos=1, routines=1, drafts={}, language=lang)
        login(page, new_email(), True, True)
        wait_sheet(page, ("¿Guardar los datos", "Save this phone"))
        acct = read_journal_any(page)["accountId"]
        cdp = dev["ctx"].new_cdp_session(page)
        cdp.send("Emulation.setCPUThrottlingRate", {"rate": 16})
        watcher = blank_page(dev["ctx"])
        page.get_by_role("button", name=re.compile(r"(Guardar en mi cuenta|Save to my account)")).click()
        seen = None
        deadline = time.time() + 25
        while time.time() < deadline:
            j = journal_get(watcher, acct)
            if j and j.get("decision") == "save" and j.get("phase") in ("copying", "merging", "verifying"):
                seen = j["phase"]
                break
            time.sleep(0.02)
        try:
            wait_sheet(page, ("Guardando tus datos en tu cuenta…", "Saving your data to your account…"), timeout_s=20)
        except Exception:
            pass
        title = sheet_title(page)
        assert_behind_sheet(page, "neutral", f"guardando {lang}")
        dismiss_achievements(page)
        page.wait_for_timeout(200)
        page.screenshot(path=str(SHOTS / shot))
        expected = "Guardando tus datos en tu cuenta…" if lang == "es" else "Saving your data to your account…"
        body_expected = "Un momento: no cierres la app." if lang == "es" else "One moment: don’t close the app."
        rep.scenario(f"estado guardando en tu cuenta ({lang})", expected in title and body_expected in sheet_text(page), f"fase={seen} título={title!r}")
        dev["ctx"].close()

    # (4) Hoja Descargando tus datos (cuenta con datos, pull retenido), es/en
    if owner_email:
        for lang, shot in (("es", "09-descargando-hoja-es.png"), ("en", "10-descargando-hoja-en.png")):
            dev = make_device(pw, browser, f"shot-downloading-{lang}", pull="hold")
            page = dev["page"]
            seed(dev, workouts=3, weight_rows=[], meals=2, photos=0, routines=1, drafts={}, language=lang)
            login(page, owner_email, False, True)
            wait_sheet(page, ("Tu cuenta ya tiene datos", "Your account already has data"))
            page.get_by_role("button", name=re.compile(r"(Continuar|Continue)")).click()
            expected = "Descargando tus datos" if lang == "es" else "Downloading your data"
            wait_sheet(page, (expected,), timeout_s=45)
            assert_behind_sheet(page, "neutral", f"descargando hoja {lang}")
            page.wait_for_timeout(300)
            page.screenshot(path=str(SHOTS / shot))
            rep.scenario(f"hoja descargando tus datos ({lang})", expected in sheet_title(page), sheet_title(page))
            dev["ctx"].close()

    # (5) Copia fallida y unión fallida, es/en (fallo previo a linked sobre la base anónima)
    dev = make_device(pw, browser, "shot-failed")
    page = dev["page"]
    small_seed(dev)
    email = new_email()
    login(page, email, True, True)
    wait_sheet(page, "¿Guardar los datos de este teléfono en tu cuenta?")
    j0 = read_journal_any(page)
    acct = j0["accountId"]
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    base_j = {"accountId": acct, "decision": "save", "createdAt": j0["createdAt"], "updatedAt": now, "probe": j0.get("probe")}
    db_name = f"GymLabDB__{acct}"
    journal_put(page, acct, {**base_j, "phase": "failed", "failedFrom": "copying", "errorCode": "copy_failed", "attempts": 1})
    page.goto(f"{BASE}/mas", wait_until="domcontentloaded")
    wait_page(page, "GymLabDB", timeout_ms=90000)
    wait_sheet(page, "No se pudo guardar la copia en este teléfono")
    assert_behind_sheet(page, "own", "copia fallida es")
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "21-copia-fallida-es.png"))
    rep.scenario("estado copia fallida (es) con Reintentar y Ahora no", "Sin una copia completa no se mueve nada" in sheet_text(page) and "Reintentar" in sheet_text(page) and "Ahora no" in sheet_text(page), sheet_text(page))
    switch_language(page, "GymLabDB", "en")
    wait_sheet(page, "Couldn’t save the copy on this phone")
    assert_behind_sheet(page, "own", "copia fallida en")
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "22-copia-fallida-en.png"))
    rep.scenario("estado copia fallida (en)", "Nothing moves without a full copy" in sheet_text(page), sheet_text(page))
    journal_put(page, acct, {**base_j, "phase": "failed", "failedFrom": "merging", "errorCode": "merge_failed", "attempts": 1})
    switch_language(page, "GymLabDB", "es")
    wait_sheet(page, "No se pudieron guardar en tu cuenta")
    assert_behind_sheet(page, "own", "unión fallida es")
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "23-union-fallida-es.png"))
    txt = sheet_text(page)
    rep.scenario("estado unión fallida (es): S6 con Reintentar, Exportar mis datos y Ahora no", "No ha cambiado nada: tus datos siguen en este teléfono, igual que antes." in txt and "Reintentar" in txt and "Exportar mis datos" in txt and "Ahora no" in txt, txt)
    switch_language(page, "GymLabDB", "en")
    wait_sheet(page, "Couldn’t save to your account")
    assert_behind_sheet(page, "own", "unión fallida en")
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "24-union-fallida-en.png"))
    rep.scenario("estado unión fallida (en)", "Nothing has changed: your data is still on this phone, just as before." in sheet_text(page) and "Export my data" in sheet_text(page), sheet_text(page))
    dev["ctx"].close()

    # (6) Sesión que necesita reconectarse (probing needs_reauth) es/en
    dev = make_device(pw, browser, "shot-reauth")
    page = dev["page"]
    small_seed(dev)
    login(page, new_email(), True, True)
    wait_sheet(page, "¿Guardar los datos de este teléfono en tu cuenta?")
    j0 = read_journal_any(page)
    acct = j0["accountId"]
    now = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    journal_put(page, acct, {"accountId": acct, "phase": "failed", "failedFrom": "probing", "errorCode": "needs_reauth", "attempts": 1, "createdAt": j0["createdAt"], "updatedAt": now, "probe": {"status": "needs_reauth", "errorCode": "needs_reauth", "probedAt": now}})
    page.goto(f"{BASE}/mas", wait_until="domcontentloaded")
    wait_sheet(page, "Tu sesión necesita reconectarse")
    assert_behind_sheet(page, "own", "reconectar es")
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "27-reconectar-es.png"))
    rep.scenario("estado sesión vencida al sondear (es)", "Vuelve a iniciar sesión para comprobar tu cuenta." in sheet_text(page), sheet_text(page))
    dev["state"]["held"]["probe"].clear()
    switch_language(page, "GymLabDB", "en")
    wait_sheet(page, "Your session needs to reconnect")
    assert_behind_sheet(page, "own", "reconectar en")
    page.wait_for_timeout(300)
    page.screenshot(path=str(SHOTS / "28-reconectar-en.png"))
    rep.scenario("estado sesión vencida al sondear (en)", "Sign in again to check your account." in sheet_text(page), sheet_text(page))
    dev["ctx"].close()


def main():
    if not stack_up():
        log("SKIP: Supabase local no está corriendo en 127.0.0.1:54321.")
        return 0
    if not port_free(BASE_PORT):
        log(f"FALLO: puerto {BASE_PORT} ocupado.")
        return 1
    supabase_url, anon_key = read_stack_env()
    tmp = Path(tempfile.mkdtemp(prefix="gymlab-link-copia-"))
    SHOTS.mkdir(parents=True, exist_ok=True)
    proc = log_fh = None
    rep = Reporter()
    only = os.environ.get("ONLY", "")
    scenarios = [
        ("accountOnly", "usar solo los de la cuenta + copia + restaurar", lambda pw, browser: scenario_account_only_and_restore(pw, browser, rep)),
        ("edit", "edición durante la subida también sube", lambda pw, browser: scenario_edit_during_upload(pw, browser, rep)),
        ("shots", "capturas es/en de los estados", lambda pw, browser: scenario_screenshots(pw, browser, rep)),
    ]
    try:
        proc, log_fh = start_dev_server(supabase_url, anon_key, tmp / "vite.log")
        if not wait_http(BASE, timeout=120):
            raise RuntimeError(f"Vite no respondió; log en {tmp / 'vite.log'}")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=True)
            for key, name, fn in scenarios:
                if only and key not in only.split(","):
                    continue
                # Las capturas usan la cuenta con datos creada por accountOnly.
                if key == "shots" and not only and not OWNER.get("email") and "accountOnly" not in only.split(","):
                    pass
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
