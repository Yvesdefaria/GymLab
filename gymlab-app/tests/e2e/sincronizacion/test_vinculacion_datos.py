# Propósito: vinculación de los datos del teléfono a la cuenta en navegador real contra Supabase local (F150 U7 T3): cuenta vacía guardada con subida real y progreso, ajustes con la copia previa al vínculo, teléfono nuevo «Descargando tus datos» sin celebrar historial, cerrar sesión / volver a entrar sin repetir / segunda cuenta sin datos, unir dos teléfonos con datos distintos y el mismo día hasta converger, «Ahora no» sin tocar nada y reintentable, sin conexión al decidir, 503 al sondear y al subir, entreno activo antes de iniciar sesión y logros al vincular (S13: sin celebrar el pasado y una celebración al ganar el siguiente).
# Cubre: F150 U7 T3 (S1–S13, L1–L2) · Ejecutar: export PLAYWRIGHT_BROWSERS_PATH='C:\Users\Yves De Faria\AppData\Local\ms-playwright'; python tests/e2e/sincronizacion/test_vinculacion_datos.py (se saltea si el stack local no está corriendo)
"""Prueba de navegador real del vínculo de datos del teléfono con la cuenta (parte 1: flujo principal).

Requisitos (solo local; nunca el proyecto real):
  npx --yes supabase@3.8.0 start && npx --yes supabase@3.8.0 db reset
"""
import json
import os
import re
import sys
import tempfile
import time
import traceback
from datetime import date, timedelta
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
    assert_behind_sheet,
    assert_no_onboarding,
    behind_sheet_kind,
    compare_tables,
    download_link_copy,
    dump,
    goto_mas,
    journal_get,
    log,
    login,
    login_send_link,
    make_device,
    new_email,
    after_link_reload,
    open_mas_via_tab,
    port_free,
    read_stack_env,
    read_store,
    release_held,
    seed,
    seed_settings_only,
    dismiss_achievements,
    dismiss_blocking_dialogs,
    dismiss_onboarding,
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

D1 = "2026-11-20"
D2 = "2026-12-02"


def weight_days(n, base=date(2026, 12, 30), start_kg=80.0):
    rows = []
    for i in range(n):
        day = base - timedelta(days=i)
        rows.append({"localDate": day.isoformat(), "weightKg": round(start_kg + i * 0.1, 1), "updatedAt": f"{day.isoformat()}T08:00:00.000Z"})
    return rows


def realistic_seed(device, language="es"):
    seed(
        device,
        workouts=150,
        weight_rows=weight_days(88),
        meals=315,
        photos=1,
        wearable_days=30,
        routines=3,
        drafts={
            "gymlab-goals": '{"goals":{"1":120}}',
            "gymlab-equipment": '{"selected":["mancuernas"]}',
            "gymLab-routineDraft": '{"title":"Borrador"}',
            "gymLab-plannerConfig": '{"days":4}',
            "gymlab.theme": "night",
        },
        language=language,
    )


def strip_derived_meta(rows):
    return [r for r in rows if "achievement" not in r.lower()]


def log_profile_row(page, db_name, label):
    for row in read_store(page, db_name, "profile"):
        log(f"PERFIL {label}: {json.dumps(row, ensure_ascii=False, sort_keys=True)}")


def log_now_hang(page, dev, acct, db_name, label):
    journal = journal_get(page, acct)
    state_rows = read_store(page, db_name, "syncState")
    state = next((r for r in state_rows if r.get("key") == "state"), None)
    progress = next((r.get("bootstrapProgress") for r in state_rows if r.get("key") == "bootstrapProgress"), None)
    lock = next((r for r in state_rows if r.get("key") == "lock"), None)
    plan = next((r.get("legacyLinkUploadPlan") for r in state_rows if r.get("key") == "legacyLinkUploadPlan"), None)
    outbox = read_store(page, db_name, "syncOutbox")
    by_status = {}
    bootstrap_by_status = {}
    samples = []
    for row in outbox:
        st = str(row.get("status"))
        by_status[st] = by_status.get(st, 0) + 1
        if row.get("bootstrap"):
            key = f"{st}:{row.get('bootstrapCounted') is True}"
            bootstrap_by_status[key] = bootstrap_by_status.get(key, 0) + 1
        if len(samples) < 8 and (row.get("tableName") == "profile" or row.get("nextAttemptAt") or row.get("attempts", 0) > 0):
            samples.append({k: row.get(k) for k in ("tableName", "recordKey", "status", "attempts", "nextAttemptAt", "bootstrap", "bootstrapCounted", "version", "sendId", "clientUpdatedAt")})
    rpcs = dev["state"].get("rpcs", [])
    log(
        f"DIAG {label}: clock={page.evaluate('() => Date.now()')} "
        f"journal={json.dumps({k: journal.get(k) for k in ('phase','attemptId','retryAt','retryCount','errorCode','upload') if journal and k in journal}, ensure_ascii=False, sort_keys=True)} "
        f"state={json.dumps(state, ensure_ascii=False, sort_keys=True)} "
        f"progress={json.dumps(progress, ensure_ascii=False, sort_keys=True)} "
        f"lock={json.dumps(lock, ensure_ascii=False, sort_keys=True)} "
        f"plan={json.dumps(({'attemptId': plan.get('attemptId'), 'changes': len(plan.get('changes', [])), 'written': plan.get('written'), 'deleted': plan.get('deleted')} if plan else None), ensure_ascii=False)} "
        f"outbox_by_status={json.dumps(by_status, sort_keys=True)} "
        f"bootstrap_by_status={json.dumps(bootstrap_by_status, sort_keys=True)} "
        f"samples={json.dumps(samples, ensure_ascii=False)} "
        f"rpcs={len(rpcs)} held_push={len(dev['state']['held']['push'])} status={status_text(page)!r}"
    )


def assert_dump_equal(a, b, exclude=(), meta_derived=False, label="dump"):
    bad = compare_tables(a, b, exclude=exclude)
    if meta_derived:
        if strip_derived_meta(a["tables"].get("meta", [])) == strip_derived_meta(b["tables"].get("meta", [])):
            bad = [t for t in bad if t != "meta"]
        extra = set(a["tables"]) ^ set(b["tables"])
    return bad


def run_scenario(name, fn):
    log(f"== {name} ==")
    try:
        fn()
    except Exception as exc:
        log(traceback.format_exc())
        raise


def scenario_empty_account(rep, pw, browser):
    dev = make_device(pw, browser, "empty")
    page = dev["page"]
    email = new_email()
    realistic_seed(dev)
    before = dump(page, "GymLabDB")
    rep.scenario("siembra anónima realista", before["counts"].get("workouts") == 150 and before["counts"].get("workoutSets") == 450 and before["counts"].get("bodyWeight") == 88 and before["counts"].get("mealEntries") == 315 and before["counts"].get("progressPhotos") == 1 and before["counts"].get("routines") == 3 and "gymlab-goals" in before["local"], str(before["counts"]))
    dev["state"]["push"] = "hold"
    login(page, email, True, True)
    wait_sheet(page, "¿Guardar los datos de este teléfono en tu cuenta?")
    assert_behind_sheet(page, "own", "hoja cuenta vacía es")
    txt = sheet_text(page)
    rep.scenario("S2 cuenta vacía: recuentos reales y fotos, es", "150 entrenos" in txt and "3 rutinas propias" in txt and "88 días de peso" in txt and "315 comidas" in txt and "Las fotos se quedan en este teléfono." in txt and "Guardar en mi cuenta" in txt and "Ahora no" in txt, txt)
    page.wait_for_timeout(250)
    page.screenshot(path=str(SHOTS / "01-hoja-vacia-es.png"))
    # Tocar fuera no cierra
    page.mouse.click(8, 8)
    page.wait_for_timeout(300)
    rep.scenario("S4 tocar fuera no cierra la hoja", sheet_title(page) == "¿Guardar los datos de este teléfono en tu cuenta?", sheet_title(page))
    # Inglés
    switch_language(page, "GymLabDB", "en")
    wait_sheet(page, "Save this phone’s data to your account?")
    assert_behind_sheet(page, "own", "hoja cuenta vacía en")
    txt_en = sheet_text(page)
    rep.scenario("S2 cuenta vacía en inglés", "150 workouts" in txt_en and "3 custom routines" in txt_en and "88 weight days" in txt_en and "315 meals" in txt_en and "Photos stay on this phone." in txt_en and "Save to my account" in txt_en and "Not now" in txt_en, txt_en)
    page.wait_for_timeout(250)
    page.screenshot(path=str(SHOTS / "02-hoja-vacia-en.png"))
    switch_language(page, "GymLabDB", "es")
    wait_sheet(page, "¿Guardar los datos de este teléfono en tu cuenta?")
    # Guardar en mi cuenta
    log_profile_row(page, "GymLabDB", "antes de elegir (anónima)")
    page.get_by_role("button", name="Guardar en mi cuenta").click()
    acct, db_name = after_link_reload(page)
    assert_no_onboarding(page, "subiendo tus datos")
    st = wait_status(page, "Subiendo tus datos", timeout_s=45)
    rep.scenario("S10 primera subida muestra «Subiendo tus datos»", "Subiendo tus datos" in st, st)
    wait_held(page, dev, "push", timeout_s=45, label="push retenido")
    bar = page.locator('[role="progressbar"]').first
    wait_until(lambda: int(bar.get_attribute("aria-valuemax") or 0) > 1000, timeout_s=30, interval=0.05, label="total del encolado completo")
    count_txt = page.locator('[data-testid="link-upload-count"]').first.inner_text()
    total = int(bar.get_attribute("aria-valuemax"))
    rep.scenario("S10 barra real con total de filas y contador «0 de N»", total > 1000 and " de " in count_txt and count_txt.startswith("0 de "), f"total={total} count={count_txt!r}")
    dismiss_achievements(page)
    page.wait_for_timeout(300)
    dismiss_achievements(page)
    page.screenshot(path=str(SHOTS / "13-subiendo-linea-es.png"))
    # Soltar un lote: el progreso sube de verdad con la barra real
    release_held(dev, "push", 1)
    wait_until(lambda: int(page.locator('[role="progressbar"]').first.get_attribute("aria-valuenow") or 0) > 0, timeout_s=30, label="progreso > 0")
    now_uploaded = int(page.locator('[role="progressbar"]').first.get_attribute("aria-valuenow"))
    count_mid = page.locator('[data-testid="link-upload-count"]').first.inner_text()
    rep.scenario("S10 el progreso avanza con cada lote confirmado", 0 < now_uploaded <= total and count_mid.split(" ")[0].replace(".", "") != "0", f"{count_mid} valuenow={now_uploaded}")
    dev["state"]["push"] = "pass"
    for _ in range(20):
        release_held(dev, "push")
        page.wait_for_timeout(300)
        snap = sync_snapshot(page, db_name)
        state = snap.get("state") or {}
        if (state.get("bootstrap") or {}).get("done") and not [r for r in snap["outbox"] if r.get("status") in ("pending", "failed")]:
            break
    wait_until(lambda: ((sync_snapshot(page, db_name).get("state") or {}).get("bootstrap") or {}).get("done") is True, timeout_s=45, label="bootstrap done")
    wait_outbox_empty(page, db_name, timeout_s=30)
    wait_status(page, "Sincronizado", timeout_s=30)
    # Datos completos en la cuenta y claves de navegador movidas
    after = dump(page, db_name)
    log_profile_row(page, db_name, "después de vincular (cuenta)")
    bad = assert_dump_equal(before, after, meta_derived=True)
    bad = [t for t in bad if t != "achievementClaims"]
    rep.scenario("S2/S7 todo el teléfono pasó a la cuenta sin pérdidas (todas las tablas)", bad == [] and after["counts"].get("workouts") == 150 and after["counts"].get("workoutSets") == 450 and after["counts"].get("progressPhotos") == 1 and after["counts"].get("wearableDays") == 30, f"diff={bad} counts={after['counts']}")
    rep.scenario("S6 claves de navegador movidas a la cuenta y fuera del storage global", page.evaluate("() => localStorage.getItem('gymlab-goals')") is None and page.evaluate("() => localStorage.getItem('gymLab-routineDraft')") is None and page.evaluate("() => localStorage.getItem('gymlab.theme')") == "night" and any(r.get("key") == "clientStorage:gymlab-goals" for r in read_store(page, db_name, "syncState")), str(after["local"].keys()))
    # Ajustes › Datos: copia previa al vínculo con fecha, registros, descarga y borrado
    dest, saved = download_link_copy(page)
    body_adjustes = page.inner_text("body")
    rep.scenario("S5 Ajustes › Datos muestra la copia previa al vínculo", "Copia previa al vínculo" in body_adjustes and "registros" in body_adjustes and "Guardada el" in body_adjustes, "")
    rep.scenario("S5 la copia descargada trae datos, fotos y claves de navegador", saved.get("app") == "GymLab" and len(saved.get("tables", {}).get("workouts", [])) == 150 and len(saved.get("tables", {}).get("progressPhotos", [])) == 1 and len(saved.get("tables", {}).get("bodyWeight", [])) == 88 and any(r.get("key") == "gymlab-goals" for r in saved.get("tables", {}).get("__browserStorage", [])), str(list(saved.get("tables", {}).keys())))
    page.wait_for_timeout(200)
    page.screenshot(path=str(SHOTS / "25-ajustes-copia-es.png"))
    switch_language(page, db_name, "en")
    page.get_by_role("button", name=re.compile(r"(Backup y restauración|Backup and restore|Backup)", re.I)).first.click(timeout=10000)
    page.wait_for_timeout(500)
    body_en = page.inner_text("body")
    rep.scenario("S5 fila de copia en inglés", "Copy from before linking" in body_en and "records" in body_en and "Download" in body_en, body_en[:0])
    page.screenshot(path=str(SHOTS / "26-ajustes-copia-en.png"))
    switch_language(page, db_name, "es")

    # Teléfono nuevo con la misma cuenta: «Descargando tus datos» y sin celebrar historial
    fresh = make_device(pw, browser, "fresh", pull="hold")
    fpage = fresh["page"]
    seed_settings_only(fresh, "es")
    login(fpage, email, False, False)
    acct_f = wait_account(fpage, timeout_s=60)
    db_f = f"GymLabDB__{acct_f}"
    wait_page(fpage, db_f, timeout_ms=120000)
    assert_no_onboarding(fpage, "teléfono nuevo primera descarga es")
    open_mas_via_tab(fpage)
    dl = wait_status(fpage, "Descargando tus datos", timeout_s=20)
    rep.scenario("S11 teléfono nuevo muestra «Descargando tus datos»", "Descargando tus datos" in dl, dl)
    wait_held(fresh["page"], fresh, "pull", timeout_s=15, label="pull retenido")
    fpage.wait_for_timeout(300)
    fpage.screenshot(path=str(SHOTS / "11-descargando-linea-es.png"))
    meta_before = read_store(fpage, db_f, "meta")
    ach_meta_before = [r for r in meta_before if str(r.get("key", "")).startswith("achievement")]
    ach_claims_before = len(read_store(fpage, db_f, "achievementClaims"))
    rep.scenario("S11 sin bases ni claims de logros durante la primera descarga", ach_meta_before == [] and ach_claims_before == 0, f"meta={[r.get('key') for r in ach_meta_before]} claims={ach_claims_before}")
    # La misma comprobación en inglés en otro teléfono nuevo (sin recargar el primero)
    fresh_en = make_device(pw, browser, "fresh-en", pull="hold")
    fen = fresh_en["page"]
    seed_settings_only(fresh_en, "en")
    login(fen, email, False, False)
    acct_fe = wait_account(fen, timeout_s=60)
    wait_page(fen, f"GymLabDB__{acct_fe}", timeout_ms=120000)
    assert_no_onboarding(fen, "teléfono nuevo primera descarga en")
    open_mas_via_tab(fen)
    wait_status(fen, "Downloading your data", timeout_s=20)
    fen.wait_for_timeout(300)
    fen.screenshot(path=str(SHOTS / "12-descargando-linea-en.png"))
    fresh_en["ctx"].close()
    fresh["state"]["pull"] = "pass"
    for _ in range(30):
        release_held(fresh, "pull")
        fpage.wait_for_timeout(300)
        if len(read_store(fpage, db_f, "workouts")) == 150 and not fresh["state"]["held"]["pull"]:
            break
    wait_until(lambda: len(read_store(fpage, db_f, "workouts")) == 150 and len(read_store(fpage, db_f, "workoutSets")) == 450, timeout_s=60, label="descarga completa en teléfono nuevo")
    wait_status(fpage, "Sincronizado", timeout_s=30)
    assert_no_onboarding(fpage, "teléfono nuevo tras descarga")
    fpage.wait_for_timeout(2500)
    modal = fpage.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]')
    rep.scenario("S11 teléfono nuevo descarga todo y no celebra historial", len(read_store(fpage, db_f, "workoutSets")) == 450 and modal.count() == 0, f"modal={modal.count()}")
    fresh["ctx"].close()

    # Cerrar sesión tras vincular: solo la pantalla de acceso
    goto_mas(page, db_name)
    page.get_by_role("button", name=re.compile(r"(Cerrar sesión|Sign out)", re.I)).first.click(timeout=10000)
    page.locator('[role="alertdialog"] button').filter(has_text=re.compile(r"(Cerrar sesión|Sign out)", re.I)).first.click(timeout=8000)
    page.wait_for_selector('input[type="email"]', timeout=30000)
    page.wait_for_timeout(600)
    body_out = page.inner_text("body")
    rep.scenario("S9 cerrar sesión tras vincular muestra solo el acceso", page.locator('[data-testid="sync-status-line"]').count() == 0 and page.locator('nav').count() == 0 and ("Iniciar sesión" in body_out or "Sign in" in body_out), body_out[:100].replace("\n", " | "))
    # Volver a entrar misma cuenta: sin hoja, sin primera subida
    pushes_before = len([u for u in dev["state"]["rpcs"] if "sync_push" in u])
    login(page, email, False, False)
    acct2 = wait_account(page, timeout_s=60)
    wait_page(page, f"GymLabDB__{acct2}", timeout_ms=120000)
    page.wait_for_timeout(2200)
    journal = journal_get(page, acct2)
    dialogs_after = page.locator('[role="dialog"]').count()
    pushes_after = len([u for u in dev["state"]["rpcs"] if "sync_push" in u])
    rep.scenario("S9 volver a entrar no repite unión ni primera subida", dialogs_after == 0 and (journal or {}).get("phase") == "done" and len(read_store(page, f"GymLabDB__{acct2}", "workouts")) == 150 and "Subiendo tus datos" not in page.inner_text("body") and pushes_after == pushes_before, f"phase={(journal or {}).get('phase')} dialogs={dialogs_after} pushes_delta={pushes_after - pushes_before}")
    # Segunda cuenta en el mismo teléfono: no ve nada
    page.goto(f"{BASE}/mas", wait_until="domcontentloaded")
    wait_page(page, f"GymLabDB__{acct2}")
    page.get_by_role("button", name=re.compile(r"(Cerrar sesión|Sign out)", re.I)).first.click(timeout=10000)
    page.locator('[role="alertdialog"] button').filter(has_text=re.compile(r"(Cerrar sesión|Sign out)", re.I)).first.click(timeout=8000)
    page.wait_for_selector('input[type="email"]', timeout=30000)
    email2 = new_email()
    login(page, email2, True, False)
    acct3 = wait_account(page, timeout_s=60)
    wait_page(page, f"GymLabDB__{acct3}", timeout_ms=120000)
    page.wait_for_timeout(1500)
    d3 = dump(page, f"GymLabDB__{acct3}")
    rep.scenario("S9 segunda cuenta en el mismo teléfono no ve ni recibe datos ajenos", acct3 != acct2 and d3["counts"].get("workouts", 0) == 0 and d3["counts"].get("mealEntries", 0) == 0 and d3["counts"].get("progressPhotos", 0) == 0 and d3["local"].get("gymlab-goals") is None, f"counts={d3['counts']} local={d3['local']}")
    rep.scenario("cuenta sin errores de página", dev["state"]["blocked"] == [] and fresh["state"]["blocked"] == [], f"blocked={dev['state']['blocked'][:2]} errors={dev['state']['errors'][:2]}")
    dev["ctx"].close()


def scenario_merge(rep, pw, browser):
    email = new_email()
    phone_b = make_device(pw, browser, "B")
    bp = phone_b["page"]
    seed(
        phone_b,
        workouts=4,
        weight_rows=[{"localDate": D1, "weightKg": 82.5, "updatedAt": f"{D1}T09:00:00.000Z"}],
        meals=3,
        photos=0,
        routines=1,
        language="es",
    )
    login(bp, email, True, True)
    wait_sheet(bp, "¿Guardar los datos de este teléfono en tu cuenta?")
    assert_behind_sheet(bp, "own", "teléfono B hoja vacía")
    txt_b = sheet_text(bp)
    rep.scenario("S2 lo que es 0 no se nombra (sin fotos) y plurales correctos", "4 entrenos" in txt_b and "1 rutina propia" in txt_b and "1 día de peso" in txt_b and "3 comidas" in txt_b and "foto" not in txt_b, txt_b)
    bp.get_by_role("button", name="Guardar en mi cuenta").click()
    acct_b, db_b = after_link_reload(bp)
    wait_until(lambda: (sync_snapshot(bp, db_b).get("state") or {}).get("bootstrap", {}).get("done") is True, timeout_s=45, label="B bootstrap")
    wait_outbox_empty(bp, db_b, timeout_s=30)
    wait_status(bp, "Sincronizado", timeout_s=30)

    phone_a = make_device(pw, browser, "A")
    ap = phone_a["page"]
    seed(
        phone_a,
        workouts=6,
        weight_rows=[
            {"localDate": D1, "weightKg": 80.0, "updatedAt": f"{D1}T07:00:00.000Z"},
            {"localDate": D2, "weightKg": 79.0, "updatedAt": f"{D2}T07:00:00.000Z"},
        ],
        meals=5,
        photos=1,
        wearable_days=3,
        routines=2,
        drafts={"gymlab-equipment": '{"selected":["mancuernas"]}'},
        language="es",
    )
    login(ap, email, False, True)
    wait_sheet(ap, "Tu cuenta ya tiene datos")
    assert_behind_sheet(ap, "own", "teléfono A hoja con datos")
    txt_a = sheet_text(ap)
    rep.scenario("S3 cuenta con datos: recuentos y dos opciones con textos exactos", "4 entrenos en la cuenta, 6 en este teléfono." in txt_a and "Unir los dos" in txt_a and "Tendrás los entrenos de la cuenta y los de este teléfono. Lo repetido no se duplica." in txt_a and "Usar solo los de la cuenta" in txt_a and "Los de este teléfono se guardan en una copia que puedes recuperar en Ajustes." in txt_a and "Continuar" in txt_a and "Ahora no" in txt_a and ap.locator('input[type="radio"][value="merge"]').is_checked(), txt_a)
    ap.wait_for_timeout(250)
    ap.screenshot(path=str(SHOTS / "03-hoja-con-datos-es.png"))
    switch_language(ap, "GymLabDB", "en")
    wait_sheet(ap, "Your account already has data")
    assert_behind_sheet(ap, "own", "teléfono A hoja con datos en")
    txt_a_en = sheet_text(ap)
    rep.scenario("S3 cuenta con datos en inglés", "4 workouts in your account, 6 on this phone." in txt_a_en and "Merge the two" in txt_a_en and "Use only your account’s data" in txt_a_en and "Continue" in txt_a_en and "Not now" in txt_a_en, txt_a_en)
    ap.wait_for_timeout(250)
    ap.screenshot(path=str(SHOTS / "04-hoja-con-datos-en.png"))
    switch_language(ap, "GymLabDB", "es")
    wait_sheet(ap, "Tu cuenta ya tiene datos")
    ap.get_by_role("button", name="Continuar").click()
    acct_a, db_a = after_link_reload(ap)
    wait_until(lambda: (sync_snapshot(ap, db_a).get("state") or {}).get("bootstrap", {}).get("done") is True, timeout_s=60, label="A bootstrap")
    wait_outbox_empty(ap, db_a, timeout_s=45)
    wait_status(ap, "Sincronizado", timeout_s=30)
    da = dump(ap, db_a)
    rep.scenario("S6 unión: 10 entrenos (4+6), 30 series, 3 rutinas propias, 8 comidas, fotos del teléfono en la cuenta", da["counts"].get("workouts") == 10 and da["counts"].get("workoutSets") == 30 and da["counts"].get("routines") == 3 and da["counts"].get("mealEntries") == 8 and da["counts"].get("progressPhotos") == 1 and da["counts"].get("wearableDays") == 3, str(da["counts"]))
    weights = da["tables"].get("bodyWeight") or []
    d1_rows = [w for w in weights if f'"{D1}"' in w]
    d2_rows = [w for w in weights if f'"{D2}"' in w]
    rep.scenario("S6 mismo día: una sola fila del día, gana el más nuevo de la cuenta (82.5) con su hora", len(weights) == 2 and len(d1_rows) == 1 and "82.5" in d1_rows[0] and f'"{D1}T09:00:00.000Z"' in d1_rows[0], str(d1_rows))
    rep.scenario("S6 se conserva la hora original de cada registro (D2 del teléfono)", len(d2_rows) == 1 and "79" in d2_rows[0] and f'"{D2}T07:00:00.000Z"' in d2_rows[0], str(d2_rows))
    rep.scenario("S6 claves de navegador del teléfono A en la cuenta", ap.evaluate("() => localStorage.getItem('gymlab-equipment')") is None and any(r.get("key") == "clientStorage:gymlab-equipment" for r in read_store(ap, db_a, "syncState")), "")
    # Teléfono B sincroniza y ambos convergen
    goto_mas(bp, db_b)
    bp.get_by_role("button", name=re.compile(r"(Sincronizar ahora|Sync now)", re.I)).first.click(timeout=8000)
    wait_until(lambda: len(read_store(bp, db_b, "workouts")) == 10 and len(read_store(bp, db_b, "bodyWeight")) == 2 and len(read_store(bp, db_b, "mealEntries")) == 8, timeout_s=45, label="B converge")
    db_dump = dump(bp, db_b)
    bad = compare_tables(da, db_dump, exclude=("progressPhotos", "wearableDays", "meta", "achievementClaims", "profile"))
    rep.scenario("S6 ambos teléfonos convergen (mismos datos normalizados)", bad == [] and db_dump["counts"].get("routines") == 3, f"diff={bad} countsB={db_dump['counts']}")
    rep.scenario("S6 las fotos se quedan en el teléfono original (B no las recibe, A no las pierde)", db_dump["counts"].get("progressPhotos") == 0 and da["counts"].get("progressPhotos") == 1, "")
    phone_a["ctx"].close()
    phone_b["ctx"].close()


def scenario_now_errors(rep, pw, browser):
    dev = make_device(pw, browser, "now", probe="fail503")
    page = dev["page"]
    email = new_email()
    seed(dev, workouts=3, weight_rows=[{"localDate": "2026-12-10", "weightKg": 81, "updatedAt": "2026-12-10T08:00:00.000Z"}], meals=2, photos=1, wearable_days=1, routines=1, drafts={"gymlab-goals": '{"goals":{"1":100}}', "gymlab.theme": "night"})
    before = dump(page, "GymLabDB")
    # 503 al sondear
    login(page, email, True, True)
    wait_sheet(page, "El servidor no respondió")
    assert_behind_sheet(page, "own", "error sonda 503")
    err_txt = sheet_text(page)
    rep.scenario("S12 error del servidor al sondear: explica y ofrece Reintentar y Ahora no", "El servidor no respondió" in err_txt and "No se pudo comprobar tu cuenta. Tus datos siguen en este teléfono, igual que antes." in err_txt and "Reintentar" in err_txt and "Ahora no" in err_txt, err_txt)
    page.wait_for_timeout(250)
    page.screenshot(path=str(SHOTS / "19-error-servidor-es.png"))
    mid = dump(page, "GymLabDB")
    rep.scenario("503 al sondear no toca ningún dato", compare_tables(before, mid) == [] and before["local"] == mid["local"], str(compare_tables(before, mid)))
    rep.scenario("503 al sondear no abre ni cambia la cuenta activa", page.evaluate("() => localStorage.getItem('gymlab.activeAccountId')") is None, "")
    dev["state"]["probe"] = "pass"
    page.get_by_role("button", name="Reintentar").click()
    wait_sheet(page, "¿Guardar los datos de este teléfono en tu cuenta?")
    rep.scenario("reintentar la sonda tras el 503 ofrece la decisión", "3 entrenos" in sheet_text(page) and "1 rutina propia" in sheet_text(page), sheet_text(page))
    # Sin conexión al decidir (S12)
    dev["ctx"].set_offline(True)
    page.get_by_role("button", name="Guardar en mi cuenta").click()
    wait_sheet(page, "Hace falta conexión")
    assert_behind_sheet(page, "own", "sin conexión al decidir")
    off_txt = sheet_text(page)
    rep.scenario("S12 sin conexión al decidir: dice que hace falta conexión y no empieza", "Hace falta conexión" in off_txt and "Se necesita conexión para continuar. Todo sigue como antes." in off_txt and "Reintentar" in off_txt and "Ahora no" in off_txt, off_txt)
    page.wait_for_timeout(250)
    page.screenshot(path=str(SHOTS / "17-sin-conexion-decidir-es.png"))
    mid = dump(page, "GymLabDB")
    journal = journal_get(page, page.evaluate("async () => { const d = await new Promise((r) => { const q = indexedDB.open('GymLabLinkJournal'); q.onsuccess = () => r(q.result); q.onerror = () => r(null); }); return null; }") or "")
    rep.scenario("S12 sin conexión al decidir: datos y claves intactos y sigue en la base anónima", compare_tables(before, mid) == [] and before["local"] == mid["local"] and page.evaluate("() => localStorage.getItem('gymlab.activeAccountId')") is None, str(compare_tables(before, mid)))
    dev["ctx"].set_offline(False)
    page.get_by_role("button", name="Reintentar").click()
    wait_sheet(page, "¿Guardar los datos de este teléfono en tu cuenta?")
    rep.scenario("S12 tras volver la conexión, reintentar vuelve a ofrecer la decisión", "¿Guardar los datos" in sheet_title(page), sheet_title(page))
    # «Ahora no»: datos y claves idénticos; se puede volver a intentar otro día
    page.get_by_role("button", name="Ahora no").click()
    wait_until(lambda: page.locator('[role="dialog"]').count() == 0, timeout_s=20, label="hoja cerrada tras Ahora no")
    page.wait_for_timeout(800)
    assert_no_onboarding(page, "tras Ahora no")
    assert behind_sheet_kind(page) == "own", f"tras Ahora no se esperaban datos propios, hay {behind_sheet_kind(page)!r}"
    after_now = dump(page, "GymLabDB")
    local_diff = [k for k in set(before["local"]) | set(after_now["local"]) if before["local"].get(k) != after_now["local"].get(k)]
    rep.scenario("S4 «Ahora no» deja todas las tablas y claves de navegador idénticas", compare_tables(before, after_now) == [] and local_diff == [] and before["counts"] == after_now["counts"], f"diff={compare_tables(before, after_now)} local_diff={local_diff}")
    sign_in_link = page.get_by_role("link", name=re.compile(r"(Iniciar sesión|Sign in)", re.I))
    active_now = page.evaluate("() => localStorage.getItem('gymlab.activeAccountId')")
    sb_keys = page.evaluate("() => Object.keys(localStorage).filter((k) => k.startsWith('sb-') && k.includes('auth-token')).length")
    rep.scenario("S4 «Ahora no» cancela la sesión: sigue como antes, sin cuenta activa y puede entrar otro día desde Más", active_now is None and sb_keys == 0 and sign_in_link.count() >= 1, f"active={active_now} signInLinks={sign_in_link.count()} sb={sb_keys}")
    # Otro día: volver a iniciar sesión con la misma cuenta vuelve a preguntar
    login(page, email, False, True)
    wait_sheet(page, "¿Guardar los datos de este teléfono en tu cuenta?")
    assert_behind_sheet(page, "own", "otro día tras Ahora no")
    rep.scenario("S4 tras «Ahora no» se puede intentar otro día y vuelve a preguntar", "¿Guardar los datos" in sheet_title(page), sheet_title(page))
    # 503 al subir: se retiene el primer envío y se responde 503 con el reloj congelado
    # (así el backoff y el mínimo de 5 min corren en el temporizador falso del navegador).
    dev["state"]["push"] = "hold"
    page.get_by_role("button", name="Guardar en mi cuenta").click()
    acct, db_name = after_link_reload(page)
    wait_status(page, "Subiendo tus datos", timeout_s=45)
    assert_no_onboarding(page, "subiendo tras 503")
    wait_held(page, dev, "push", timeout_s=45, label="primer envío retenido", ready=lambda: (journal_get(page, acct).get("upload") or {}).get("enqueuedAt"))
    page.clock.install()
    route = dev["state"]["held"]["push"].pop(0)
    route.fulfill(status=503, content_type="application/json", body='{"message":"unavailable"}')
    deadline = time.time() + 20
    while time.time() < deadline:
        out_now = read_store(page, db_name, "syncOutbox")
        if any(r.get("attempts", 0) >= 1 for r in out_now):
            break
        page.wait_for_timeout(200)
    snap = sync_snapshot(page, db_name)
    pending = [r for r in snap["outbox"] if r.get("status") in ("pending", "failed")]
    progress = next((r for r in read_store(page, db_name, "syncState") if r.get("key") == "bootstrapProgress"), None)
    st = status_text(page)
    rep.scenario("S10/S12 503 al subir: sigue «Subiendo tus datos» sin perder filas ni marcar la subida como hecha", "Subiendo tus datos" in st and len(pending) > 0 and (progress or {}).get("bootstrapProgress", {}).get("uploaded") == 0 and len(read_store(page, db_name, "workouts")) == 3 and (journal_get(page, acct) or {}).get("phase") == "uploading", f"st={st!r} pending={len(pending)} progress={(progress or {}).get('bootstrapProgress')} outbox0={[(r.get('status'), r.get('attempts')) for r in snap['outbox'][:2]]}")
    page.screenshot(path=str(SHOTS / "15-subiendo-503-es.png"))
    # Volver el servidor: el programador reintenta solo al vencer el mínimo/backoff (5 min)
    dev["state"]["push"] = "pass"
    log_now_hang(page, dev, acct, db_name, "antes de fast_forward")
    page.clock.fast_forward(6 * 60_000)
    log_now_hang(page, dev, acct, db_name, "tras fast_forward")
    try:
        wait_until(lambda: (journal_get(page, acct) or {}).get("phase") == "done", timeout_s=45, label="subida completa tras 503")
    except AssertionError:
        log_now_hang(page, dev, acct, db_name, "al vencer 45s")
        raise
    page.wait_for_timeout(1500)
    _out = read_store(page, db_name, "syncOutbox")
    _boot_pending = [r for r in _out if r.get("bootstrap") and r.get("status") in ("pending", "failed")]
    _progress = next((r.get("bootstrapProgress") for r in read_store(page, db_name, "syncState") if r.get("key") == "bootstrapProgress"), {})
    rep.scenario("S10 tras volver el servidor la primera subida se reanuda sola y termina", len(read_store(page, db_name, "workouts")) == 3 and (journal_get(page, acct) or {}).get("phase") == "done" and _boot_pending == [] and _progress.get("uploaded") == _progress.get("total"), f"pending_bootstrap={len(_boot_pending)} progress={_progress}")
    rep.scenario("S10 la línea ya no muestra «Subiendo tus datos» al terminar", "Subiendo tus datos" not in status_text(page), status_text(page))
    dev["ctx"].close()


def scenario_active_workout(rep, pw, browser):
    dev = make_device(pw, browser, "workout")
    page = dev["page"]
    email = new_email()
    seed(dev, workouts=2, weight_rows=[{"localDate": "2026-12-11", "weightKg": 78, "updatedAt": "2026-12-11T08:00:00.000Z"}], meals=1, photos=0, routines=1, language="es")
    # Pedir el enlace mágico y no abrirlo todavía
    link = login_send_link(page, email, True, True)
    # Empezar un entreno desde Inicio (rutina del catálogo sembrado)
    page.goto(BASE + "/", wait_until="domcontentloaded")
    wait_page(page, "GymLabDB")
    page.wait_for_timeout(600)
    dismiss_blocking_dialogs(page)
    started = False
    for name in (r"Full Body Express", r"Torso", r"Empuje", r"Pierna", r"Cuerpo completo"):
        btn = page.get_by_role("button", name=re.compile(name, re.I))
        if btn.count() > 0:
            try:
                btn.first.click(timeout=8000)
                started = True
                break
            except Exception:
                pass
    if not started:
        # Último recurso: botón de entreno libre / empezar
        btn = page.get_by_role("button", name=re.compile(r"(Empezar|Start|Entrenar ahora|Quick workout)", re.I))
        if btn.count() > 0:
            btn.first.click(timeout=8000)
            started = True
    wait_until(lambda: page.evaluate("() => { try { const raw = localStorage.getItem('gymLab-activeWorkout'); if (!raw) return false; const p = JSON.parse(raw); return Boolean(p?.state?.startedAt); } catch (e) { return false; } }"), timeout_s=10, label="borrador de entreno activo")
    rep.scenario("entreno iniciado antes de iniciar sesión", started and "/entrenamiento/active" in page.url, page.url)
    # Abrir el enlace mágico con el entreno activo: la sesión entra pero no aparece la hoja ni navega a Más
    page.goto(link, wait_until="domcontentloaded", timeout=90000)
    page.wait_for_timeout(4000)
    rep.scenario("S1 con entreno activo no aparece la hoja ni navega a Más", page.locator('[role="dialog"]').count() == 0 and "/mas" not in page.url, page.url)
    rep.scenario("S1 el entreno activo sigue en curso tras iniciar sesión", page.evaluate("() => { try { const p = JSON.parse(localStorage.getItem('gymLab-activeWorkout') || 'null'); return Boolean(p?.state?.startedAt); } catch (e) { return false; } }"), page.url)
    # Ir a Más a mano tampoco muestra la hoja durante el entreno
    page.goto(f"{BASE}/mas", wait_until="domcontentloaded")
    page.wait_for_timeout(2500)
    ndialogs = len(page.locator('[role="dialog"]').all())
    rep.scenario("S1 en Más durante el entreno la hoja sigue oculta", page.locator('[role="dialog"] h2').count() == 0, f"dialogs={ndialogs}")
    # Terminar el entreno: al acabar aparece la hoja en Más
    page.goto(f"{BASE}/entrenamiento/active", wait_until="domcontentloaded")
    page.wait_for_timeout(1200)
    for label in (r"(Skip warm-?up|Saltar calentamiento)",):
        b = page.get_by_role("button", name=re.compile(label, re.I))
        if b.count() > 0:
            try:
                b.first.click(timeout=2500)
            except Exception:
                pass
    page.get_by_role("button", name=re.compile(r"(Finalizar entreno|Finish workout)", re.I)).first.click(timeout=15000)
    page.wait_for_timeout(500)
    save_anyway = page.get_by_role("button", name=re.compile(r"(Guardar igualmente|Save anyway)", re.I))
    if save_anyway.count() > 0 and save_anyway.first.is_visible():
        save_anyway.first.click()
    page.wait_for_timeout(1500)
    for _ in range(6):
        modal = page.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]')
        if modal.count() > 0:
            try:
                modal.first.get_by_role("button").last.click(timeout=2000)
            except Exception:
                pass
            page.wait_for_timeout(400)
            continue
        journal_sheet = page.locator('[role="dialog"][aria-label="Bitácora"], [role="dialog"][aria-label="Journal"]')
        if journal_sheet.count() > 0:
            try:
                journal_sheet.first.get_by_role("button", name=re.compile(r"^(Omitir|Skip)$", re.I)).click(timeout=2000)
            except Exception:
                pass
            page.wait_for_timeout(400)
            continue
        break
    wait_until(lambda: page.evaluate("() => { try { const p = JSON.parse(localStorage.getItem('gymLab-activeWorkout') || 'null'); return !p?.state?.startedAt; } catch (e) { return true; } }"), timeout_s=20, label="entreno finalizado")
    wait_sheet(page, ("¿Guardar los datos de este teléfono en tu cuenta?", "Tu cuenta ya tiene datos"), timeout_s=35)
    assert_behind_sheet(page, "own", "hoja tras entreno")
    rep.scenario("S1 al terminar el entreno aparece la hoja en Más", "/mas" in page.url and page.locator('[role="dialog"] h2').count() == 1, f"url={page.url} title={sheet_title(page)!r}")
    dev["ctx"].close()


def scenario_achievements_s13(rep, pw, browser):
    """S13: al vincular no se celebra nada del pasado; el siguiente logro se celebra una vez."""
    dev = make_device(pw, browser, "s13")
    page = dev["page"]
    email = new_email()
    # 2 entrenos (logros del pasado) y sin pesos: el primer peso será el logro nuevo.
    seed(dev, workouts=2, weight_rows=[], meals=0, photos=0, routines=1, language="es")
    phone_meta = {
        r.get("key"): r.get("value")
        for r in read_store(page, "GymLabDB", "meta")
        if str(r.get("key", "")).startswith("achievement")
    }
    phone_claims = read_store(page, "GymLabDB", "achievementClaims")
    rep.scenario(
        "S13 el teléfono ya tiene logros del pasado guardados y sus contadores en meta",
        len(phone_claims) >= 1
        and "achievementCumulativeBase" in phone_meta
        and "achievementPrBase" in phone_meta
        and "achievementPolicyActivation" in phone_meta
        and "achievementClaimsActivatedAt" in phone_meta,
        f"claims={len(phone_claims)} claves={sorted(phone_meta)}",
    )
    login(page, email, True, True)
    wait_sheet(page, "¿Guardar los datos de este teléfono en tu cuenta?")
    page.get_by_role("button", name="Guardar en mi cuenta").click()
    acct, db_name = after_link_reload(page)
    wait_link_finished(page, acct)
    wait_status(page, "Sincronizado", timeout_s=30)
    page.wait_for_timeout(2500)
    modal = page.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]')
    rep.scenario("S13 tras vincular no se celebra nada del pasado", modal.count() == 0, f"modal={modal.count()}")
    account_meta = {
        r.get("key"): r.get("value")
        for r in read_store(page, db_name, "meta")
        if str(r.get("key", "")).startswith("achievement")
    }
    account_claims = read_store(page, db_name, "achievementClaims")

    def parse_counter(value):
        if isinstance(value, str):
            try:
                return json.loads(value)
            except Exception:
                return value
        return value

    phone_counters = {k: parse_counter(v) for k, v in phone_meta.items()}
    account_counters = {k: parse_counter(v) for k, v in account_meta.items()}
    phone_keys = {r.get("claimKey") for r in phone_claims}
    account_keys = {r.get("claimKey") for r in account_claims}
    rep.scenario(
        "S13 cuenta vacía: los contadores y premios del pasado pasan tal cual a la cuenta",
        all(account_counters.get(k) == phone_counters.get(k) for k in phone_counters)
        and phone_keys <= account_keys,
        f"telefono={sorted(phone_counters)} cuenta={sorted(account_counters)} claims={len(phone_claims)}->{len(account_claims)}",
    )
    # Siguiente logro ganado de verdad: primer registro de peso con el repositorio.
    claims_before_weight = len(account_claims)
    add_weight_via_repo(page, date.today().isoformat(), 82.0)
    wait_until(
        lambda: page.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]').count() == 1,
        timeout_s=25,
        label="celebración del logro nuevo",
    )
    after_claims = read_store(page, db_name, "achievementClaims")
    new_ids = [r.get("achievementId") for r in after_claims if r.get("claimKey") not in account_keys]
    rep.scenario(
        "S13 el siguiente logro se celebra una sola vez",
        len(after_claims) == claims_before_weight + 1 and new_ids == ["cuerpo-primer-peso"],
        f"claims={claims_before_weight}->{len(after_claims)} nuevos={new_ids}",
    )
    dismiss_achievements(page)
    page.wait_for_timeout(2000)
    rep.scenario(
        "S13 la celebración no se repite",
        page.locator('[role="dialog"][aria-labelledby="achievement-modal-title"]').count() == 0,
        "",
    )
    dev["ctx"].close()


def main():
    if not stack_up():
        log("SKIP: Supabase local no está corriendo en 127.0.0.1:54321.")
        return 0
    if not port_free(BASE_PORT):
        log(f"FALLO: puerto {BASE_PORT} ocupado.")
        return 1
    supabase_url, anon_key = read_stack_env()
    tmpdir = Path(tempfile.mkdtemp(prefix="gymlab-link-e2e-"))
    SHOTS.mkdir(parents=True, exist_ok=True)
    proc = log_fh = None
    rep = Reporter()
    only = os.environ.get("ONLY", "")
    scenarios = [
        ("empty", "cuenta vacía guardada + ajustes + teléfono nuevo + cerrar sesión/re-entrar/otra cuenta", scenario_empty_account),
        ("merge", "unir dos teléfonos + mismo día + converger", scenario_merge),
        ("now", "«Ahora no» + sin conexión al decidir + 503 sonda y subida", scenario_now_errors),
        ("workout", "entreno iniciado antes de iniciar sesión", scenario_active_workout),
        ("s13", "logros al vincular: sin celebrar el pasado y una celebración al ganar el siguiente", scenario_achievements_s13),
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
                    fn(rep, pw, browser)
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
