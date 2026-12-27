# Propósito: Pulso en vivo (F161 T8b) con transporte falso: chip en la cabecera de sesión a 360 px (noche/día, sin truncar el kicker, target ≥44 px), sin señal que reconecta, guardado al terminar en workoutHeartRates y sección Pulso en vivo en Reloj.
# Cubre: Fase 161 T8b (S10, S11) · Ejecutar: python tests/e2e/scripts/with_server.py tests/e2e/entrenamiento/test_live_heart_rate.py
import datetime
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from playwright.sync_api import expect, sync_playwright

from scripts.app_boot import boot_app

PORT = os.environ.get("E2E_PORT", "5173")
BASE = f"http://localhost:{PORT}"
SHOT_DIR = os.path.join("tests", "screenshots", "f161-t8b")
CONNECTED_SHOT_DIR = os.path.join("tests", "screenshots", "f161-t9b")

FAKE_TRANSPORT_JS = """
(() => {
  const state = {
    supported: true,
    bluetoothOn: true,
    permission: true,
    device: { name: 'HR Watch 4F2A' },
    state: 'connecting',
    lost: false,
    noHeartRate: false,
    bpm: 128,
    seq: 0,
    startCalls: 0,
    stopCalls: 0,
    lastShowAll: null,
    pairResult: 'paired',
    pairCalls: 0,
    listCalls: 0,
    listError: false,
    pairConnectedCalls: [],
    pairConnectedResult: 'paired',
    connectedList: { permission: true, bluetoothOn: true, devices: [] },
  };
  window.__gymlabHeartRateFake = state;
  window.__gymlabHeartRateTransport = {
    getLiveStatus: async () => ({
      supported: state.supported,
      bluetoothOn: state.bluetoothOn,
      permission: state.permission,
      device: state.device,
      state: state.state,
    }),
    pairDevice: async ({ showAll }) => {
      state.pairCalls += 1;
      state.lastShowAll = showAll;
      if (state.pairResult === 'paired') {
        state.device = { name: 'HR Watch 4F2A' };
        return { result: 'paired', device: state.device };
      }
      return { result: state.pairResult, device: null };
    },
    listConnectedDevices: async () => {
      state.listCalls += 1;
      if (state.listError) throw new Error('list failed');
      return state.connectedList;
    },
    pairConnected: async ({ ref }) => {
      state.pairConnectedCalls.push(ref);
      if (state.pairConnectedResult === 'paired') {
        const found = state.connectedList.devices.find((d) => d.ref === ref);
        state.device = { name: found ? found.name : '' };
        return { result: 'paired', device: state.device };
      }
      return { result: state.pairConnectedResult, device: null };
    },
    unpairDevice: async () => {
      state.device = null;
      state.state = 'idle';
      return { device: null };
    },
    startLive: async () => {
      state.startCalls += 1;
      if (!state.device) return { state: 'idle' };
      if (state.noHeartRate) {
        state.state = 'noHeartRate';
        return { state: state.state };
      }
      state.state = state.lost ? 'lost' : 'connected';
      return { state: state.state };
    },
    stopLive: async () => {
      state.stopCalls += 1;
      state.state = 'idle';
      return { state: 'idle' };
    },
    readLive: async ({ afterSeq }) => {
      if (!state.device) return { state: 'idle', samples: [] };
      if (state.noHeartRate) {
        state.state = 'noHeartRate';
        return { state: 'noHeartRate', samples: [] };
      }
      if (state.lost) {
        state.state = 'lost';
        return { state: 'lost', samples: [] };
      }
      state.state = 'connected';
      const seq = state.seq + 1;
      if (seq > afterSeq) {
        state.seq = seq;
        return {
          state: 'connected',
          samples: [{ seq, t: Date.now(), bpm: state.bpm }],
        };
      }
      return { state: 'connected', samples: [] };
    },
  };
})()
"""


def active_storage(started_at):
    return json.dumps(
        {
            "state": {
                "workoutId": None,
                "startedAt": started_at,
                "routineId": None,
                "routineDayId": None,
                "exercises": [
                    {
                        "exerciseId": 1,
                        "exerciseName": "Press de banca con barra",
                        "sets": [
                            {
                                "id": "set-1",
                                "exerciseId": 1,
                                "exerciseName": "Press de banca con barra",
                                "setNumber": 1,
                                "weightKg": 80,
                                "reps": 8,
                                "completed": True,
                            }
                        ],
                    }
                ],
                "sessionNote": "",
                "restSeconds": 90,
                "restMode": "auto",
                "routineRestSec": None,
                "autoRestSeconds": 90,
                "warmupSeen": True,
                "restEndsAt": None,
            },
            "version": 0,
        }
    )


def set_theme(page, theme):
    page.evaluate(
        """(theme) => {
            localStorage.setItem('gymlab.theme', theme);
            document.documentElement.dataset.theme = theme;
        }""",
        theme,
    )
    page.wait_for_timeout(120)


def seed_active_session(page):
    started = (
        datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(minutes=2)
    ).isoformat().replace("+00:00", "Z")
    page.evaluate(
        "(value) => localStorage.setItem('gymLab-activeWorkout', value)",
        active_storage(started),
    )
    page.goto(f"{BASE}/entrenamiento/active", wait_until="load")
    page.wait_for_selector("h1", timeout=20000)
    page.wait_for_timeout(500)


def active_chip_checks(page):
    chip = page.locator('[data-live-heart-rate-state]')
    expect(chip).to_be_visible(timeout=8000)
    expect(chip).to_have_attribute(
        "aria-label", "Pulso: 128 latidos por minuto", timeout=8000
    )
    box = chip.bounding_box()
    assert box is not None, "chip sin caja"
    assert box["height"] >= 44, f"chip height {box['height']} < 44"
    assert box["width"] >= 44, f"chip width {box['width']} < 44"
    assert box["x"] + box["width"] <= 360.5, f"chip desborda 360: {box}"

    # El kicker «En curso · mm:ss» no se trunca a 360 px con el chip visible.
    kicker = page.locator("header p").first
    captured = kicker.evaluate(
        """(el) => ({
            text: el.textContent || '',
            truncated: el.scrollWidth > el.clientWidth + 1,
            visible: el.clientWidth > 0,
        })"""
    )
    assert captured["visible"], "kicker no visible"
    assert "En curso" in captured["text"], captured
    assert not captured["truncated"], f"kicker truncado a 360: {captured}"
    dots = page.locator('button[aria-label="Más opciones"]')
    expect(dots).to_be_visible()
    dbox = dots.bounding_box()
    assert dbox is not None and dbox["x"] + dbox["width"] <= 360.5, f"dots {dbox}"


def db_heart_rates(page):
    return page.evaluate(
        """async () => {
            const db = await new Promise((res, rej) => {
                const r = indexedDB.open('GymLabDB');
                r.onsuccess = () => res(r.result);
                r.onerror = () => rej(r.error);
            });
            return await new Promise((res, rej) => {
                const q = db.transaction('workoutHeartRates', 'readonly')
                    .objectStore('workoutHeartRates').getAll();
                q.onsuccess = () => res(q.result);
                q.onerror = () => rej(q.error);
            });
        }"""
    )


def run_active_flow(browser):
    errors = []
    context = browser.new_context(viewport={"width": 360, "height": 800})
    context.add_init_script(FAKE_TRANSPORT_JS)
    page = context.new_page()
    console_errors = []
    page.on(
        "console",
        lambda m: console_errors.append(f"console.{m.type}: {m.text}")
        if m.type == "error"
        else None,
    )
    page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
    try:
        boot_app(page, "es")
        seed_active_session(page)

        active_chip_checks(page)
        set_theme(page, "night")
        page.screenshot(
            path=os.path.join(SHOT_DIR, "vivo-chip-night-360.png"), full_page=False
        )
        set_theme(page, "day")
        page.screenshot(
            path=os.path.join(SHOT_DIR, "vivo-chip-day-360.png"), full_page=False
        )
        set_theme(page, "night")

        # Sin señal: desaparece el número viejo, el chip queda en «—» y el estado
        # cortés avisa una vez; tocar reconecta y vuelve el valor.
        page.evaluate("() => { window.__gymlabHeartRateFake.lost = true; }")
        expect(chip_locator(page)).to_have_attribute(
            "aria-label", "Sin señal del reloj. Reconectar", timeout=6000
        )
        expect(chip_locator(page)).to_contain_text("—")
        assert "128" not in chip_locator(page).inner_text()
        status = page.locator('[role="status"]').first
        assert "Sin señal de tu reloj" in status.inner_text()
        page.evaluate("() => { window.__gymlabHeartRateFake.lost = false; }")
        chip_locator(page).click()
        expect(chip_locator(page)).to_have_attribute(
            "aria-label", "Pulso: 128 latidos por minuto", timeout=6000
        )

        # Al terminar se guarda el resumen live:bluetooth en workoutHeartRates.
        page.get_by_role("button", name="Finalizar entreno").first.click()
        page.wait_for_timeout(1800)
        rows = db_heart_rates(page)
        assert len(rows) >= 1, f"no se guardó pulso en vivo: {rows}"
        row = rows[0]
        assert row.get("source") == "live:bluetooth", row
        assert row.get("sampleCount", 0) >= 1, row
        assert row.get("coveredMinutes", 0) >= 1, row
        assert "HR Watch" not in json.dumps(row), row
        assert "deviceName" not in row and "mac" not in row, row
    except Exception as error:  # noqa: BLE001
        errors.append(str(error))
    finally:
        errors.extend(console_errors)
        context.close()
    return errors


def chip_locator(page):
    return page.locator('[data-live-heart-rate-state]')


def run_reloj_flow(browser):
    errors = []
    context = browser.new_context(viewport={"width": 360, "height": 800})
    context.add_init_script(FAKE_TRANSPORT_JS)
    page = context.new_page()
    console_errors = []
    page.on(
        "console",
        lambda m: console_errors.append(f"console.{m.type}: {m.text}")
        if m.type == "error"
        else None,
    )
    page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
    try:
        boot_app(page, "es")
        page.goto(f"{BASE}/wearables", wait_until="networkidle")
        page.wait_for_timeout(400)
        expect(page.get_by_role("heading", name="Pulso en vivo")).to_be_visible()
        expect(page.get_by_text("HR Watch 4F2A · conectado")).to_be_visible(timeout=8000)
        expect(page.get_by_text("lpm ahora")).to_be_visible()
        # La etiqueta del origen no muestra el valor crudo live:bluetooth.
        assert "live:bluetooth" not in page.locator("body").inner_text()

        set_theme(page, "night")
        page.screenshot(
            path=os.path.join(SHOT_DIR, "vivo-reloj-paired-night-360.png"),
            full_page=True,
        )
        set_theme(page, "day")
        page.screenshot(
            path=os.path.join(SHOT_DIR, "vivo-reloj-paired-day-360.png"),
            full_page=True,
        )
        set_theme(page, "night")

        # Desvincular pide confirmación y vuelve al estado sin vincular.
        page.get_by_role("button", name="Desvincular").click()
        dialog = page.get_by_role("alertdialog", name="¿Desvincular el dispositivo?")
        expect(dialog).to_be_visible()
        dialog.get_by_role("button", name="Desvincular").click()
        expect(page.get_by_role("button", name="Vincular dispositivo")).to_be_visible(
            timeout=6000
        )
        page.screenshot(
            path=os.path.join(SHOT_DIR, "vivo-reloj-unpaired-night-360.png"),
            full_page=True,
        )

        # Cancelar la búsqueda muestra también la ayuda de «¿No aparece tu reloj?».
        page.evaluate("() => { window.__gymlabHeartRateFake.pairResult = 'cancelled'; }")
        page.get_by_role("button", name="Vincular dispositivo").click()
        expect(page.get_by_role("status")).to_contain_text(
            "No se vinculó ningún dispositivo."
        )
        expect(page.get_by_role("status")).to_contain_text("¿No aparece tu reloj?")
        page.evaluate("() => { window.__gymlabHeartRateFake.pairResult = 'paired'; }")

        # Dispositivo sin 0x180D: noHeartRate claro, sin bucle de reconexión y con vincular otro.
        page.evaluate(
            "() => { const s = window.__gymlabHeartRateFake; s.noHeartRate = true; s.startCalls = 0; }"
        )
        page.get_by_role("button", name="Vincular dispositivo").click()
        expect(
            page.get_by_text("Este dispositivo no comparte el pulso", exact=True)
        ).to_be_visible(timeout=6000)
        expect(page.get_by_text("HR Watch 4F2A · no comparte el pulso")).to_be_visible()
        expect(page.get_by_text("Sin señal de tu reloj")).to_have_count(0)
        starts = page.evaluate("() => window.__gymlabHeartRateFake.startCalls")
        page.wait_for_timeout(2500)
        assert (
            page.evaluate("() => window.__gymlabHeartRateFake.startCalls") == starts
        ), "el dispositivo sin pulso no debe reconectar en bucle"
        page.get_by_role("button", name="Vincular otro dispositivo").click()
        expect(page.get_by_role("button", name="Vincular dispositivo")).to_be_visible(
            timeout=6000
        )
        page.evaluate("() => { window.__gymlabHeartRateFake.noHeartRate = false; }")
    except Exception as error:  # noqa: BLE001
        errors.append(str(error))
    finally:
        errors.extend(console_errors)
        context.close()
    return errors


def assert_connected_screen_fits(page):
    metrics = page.evaluate(
        """() => ({
            vw: window.innerWidth,
            sw: document.documentElement.scrollWidth,
        })"""
    )
    assert metrics["sw"] <= metrics["vw"] + 1, f"desborda horizontal a 360: {metrics}"


def assert_offer_rows(page, names):
    for name in names:
        row = page.get_by_role("button", name=name, exact=True)
        expect(row).to_be_visible()
        box = row.bounding_box()
        assert box is not None, f"fila {name} sin caja"
        assert box["height"] >= 44, f"fila {name} altura {box['height']} < 44"
        assert box["x"] >= -0.5 and box["x"] + box["width"] <= 360.5, f"fila {name} desborda: {box}"
        assert row.get_attribute("disabled") is None


def open_unpaired_reloj(browser):
    context = browser.new_context(viewport={"width": 360, "height": 800})
    context.add_init_script(FAKE_TRANSPORT_JS)
    page = context.new_page()
    boot_app(page, "es")
    page.goto(f"{BASE}/wearables", wait_until="networkidle")
    page.wait_for_timeout(400)
    expect(page.get_by_role("heading", name="Pulso en vivo")).to_be_visible()
    # El transporte falso arranca con un dispositivo vinculado: se desvincula por la UI
    # para dejar la sección en su estado sin vincular sin recargar (recargar reinicia el init script).
    if page.get_by_role("button", name="Desvincular").count() > 0:
        page.get_by_role("button", name="Desvincular").click()
        dialog = page.get_by_role("alertdialog", name="¿Desvincular el dispositivo?")
        expect(dialog).to_be_visible()
        dialog.get_by_role("button", name="Desvincular").click()
    expect(page.get_by_role("button", name="Vincular dispositivo")).to_be_visible(timeout=6000)
    page.evaluate("() => { window.__gymlabHeartRateFake.bpm = 128; }")
    return context, page


def run_connected_branches(browser):
    errors = []
    context = None
    try:
        # Rama 1: ya conectados que comparten pulso o no se pudo comprobar se ofrecen por nombre.
        context, page = open_unpaired_reloj(browser)
        console_errors = []
        page.on(
            "console",
            lambda m: console_errors.append(f"console.{m.type}: {m.text}")
            if m.type == "error"
            else None,
        )
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
        page.evaluate(
            """() => {
                const s = window.__gymlabHeartRateFake;
                s.connectedList = {
                    permission: true,
                    bluetoothOn: true,
                    devices: [
                        { ref: 'c1', name: 'EF18', heartRate: 'yes' },
                        { ref: 'c2', name: '', heartRate: 'unknown' },
                        { ref: 'c3', name: 'Auriculares', heartRate: 'no' },
                    ],
                };
            }"""
        )
        page.get_by_role("button", name="Vincular dispositivo").click()
        assert_offer_rows(page, ["EF18", "Dispositivo sin nombre"])
        expect(page.get_by_role("button", name="Auriculares", exact=True)).to_have_count(0)
        expect(page.get_by_role("button", name="Buscar otro dispositivo")).to_be_visible()
        assert page.evaluate("() => window.__gymlabHeartRateFake.pairCalls") == 0
        assert_connected_screen_fits(page)

        set_theme(page, "night")
        page.screenshot(
            path=os.path.join(CONNECTED_SHOT_DIR, "conectados-oferta-night-360.png"),
            full_page=True,
        )
        set_theme(page, "day")
        page.screenshot(
            path=os.path.join(CONNECTED_SHOT_DIR, "conectados-oferta-day-360.png"),
            full_page=True,
        )
        set_theme(page, "night")

        # Elegir uno ofrecido guarda ese dispositivo y mantiene la prueba en vivo.
        page.get_by_role("button", name="EF18", exact=True).click()
        assert page.evaluate("() => window.__gymlabHeartRateFake.pairConnectedCalls") == ["c1"]
        expect(page.get_by_text("EF18 · conectado")).to_be_visible(timeout=8000)
        expect(page.get_by_text("lpm ahora")).to_be_visible(timeout=8000)
        page.wait_for_timeout(400)
        errors.extend(console_errors)
        context.close()
        context = None

        # Rama 2: conectados pero ninguno comparte el pulso -> mensaje con nombre y sin búsqueda vacía.
        context, page = open_unpaired_reloj(browser)
        console_errors = []
        page.on(
            "console",
            lambda m: console_errors.append(f"console.{m.type}: {m.text}")
            if m.type == "error"
            else None,
        )
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
        page.evaluate(
            """() => {
                const s = window.__gymlabHeartRateFake;
                s.pairResult = 'cancelled';
                s.connectedList = {
                    permission: true,
                    bluetoothOn: true,
                    devices: [
                        { ref: 'n1', name: 'EF18', heartRate: 'no' },
                        { ref: 'n2', name: 'Charge 6', heartRate: 'no' },
                    ],
                };
            }"""
        )
        page.get_by_role("button", name="Vincular dispositivo").click()
        status = page.get_by_role("status").first
        expect(status).to_contain_text(
            "EF18 y Charge 6 están conectados a tu teléfono, pero no comparten el pulso por Bluetooth."
        )
        expect(page.get_by_role("button", name="Buscar otro dispositivo")).to_be_visible()
        assert page.evaluate("() => window.__gymlabHeartRateFake.pairCalls") == 0
        assert_connected_screen_fits(page)

        set_theme(page, "night")
        page.screenshot(
            path=os.path.join(CONNECTED_SHOT_DIR, "conectados-ninguno-night-360.png"),
            full_page=True,
        )
        set_theme(page, "day")
        page.screenshot(
            path=os.path.join(CONNECTED_SHOT_DIR, "conectados-ninguno-day-360.png"),
            full_page=True,
        )
        set_theme(page, "night")

        page.get_by_role("button", name="Buscar otro dispositivo").click()
        expect(page.get_by_role("status").first).to_contain_text(
            "No se vinculó ningún dispositivo."
        )
        assert page.evaluate("() => window.__gymlabHeartRateFake.pairCalls") == 1
        assert page.evaluate("() => window.__gymlabHeartRateFake.lastShowAll") is False

        # Singular para un solo conectado que no comparte.
        page.evaluate(
            """() => {
                const s = window.__gymlabHeartRateFake;
                s.pairResult = 'cancelled';
                s.connectedList = {
                    permission: true,
                    bluetoothOn: true,
                    devices: [{ ref: 'n1', name: 'EF18', heartRate: 'no' }],
                };
            }"""
        )
        page.get_by_role("button", name="Vincular dispositivo").click()
        expect(page.get_by_role("status").first).to_contain_text(
            "EF18 está conectado a tu teléfono, pero no comparte el pulso por Bluetooth."
        )
        errors.extend(console_errors)
        context.close()
        context = None

        # Rama 3: si el listado falla, se cae al buscador del sistema; permiso/Bluetooth no abren búsqueda.
        context, page = open_unpaired_reloj(browser)
        console_errors = []
        page.on(
            "console",
            lambda m: console_errors.append(f"console.{m.type}: {m.text}")
            if m.type == "error"
            else None,
        )
        page.on("pageerror", lambda e: console_errors.append(f"pageerror: {e}"))
        page.evaluate(
            """() => {
                const s = window.__gymlabHeartRateFake;
                s.listError = true;
                s.pairResult = 'cancelled';
            }"""
        )
        page.get_by_role("button", name="Vincular dispositivo").click()
        expect(page.get_by_role("status").first).to_contain_text(
            "No se vinculó ningún dispositivo."
        )
        expect(page.get_by_role("status").first).to_contain_text("¿No aparece tu reloj?")
        assert page.evaluate("() => window.__gymlabHeartRateFake.pairCalls") == 1
        assert page.evaluate("() => window.__gymlabHeartRateFake.lastShowAll") is False
        assert_connected_screen_fits(page)

        set_theme(page, "night")
        page.screenshot(
            path=os.path.join(CONNECTED_SHOT_DIR, "conectados-caida-night-360.png"),
            full_page=True,
        )
        set_theme(page, "day")
        page.screenshot(
            path=os.path.join(CONNECTED_SHOT_DIR, "conectados-caida-day-360.png"),
            full_page=True,
        )
        set_theme(page, "night")

        page.evaluate(
            """() => {
                const s = window.__gymlabHeartRateFake;
                s.listError = false;
                s.connectedList = { permission: false, bluetoothOn: true, devices: [] };
            }"""
        )
        page.get_by_role("button", name="Vincular dispositivo").click()
        expect(page.get_by_role("status").first).to_contain_text(
            "GymLab necesita permiso de Bluetooth"
        )
        assert page.evaluate("() => window.__gymlabHeartRateFake.pairCalls") == 1

        page.evaluate(
            """() => {
                const s = window.__gymlabHeartRateFake;
                s.connectedList = { permission: true, bluetoothOn: false, devices: [] };
            }"""
        )
        page.get_by_role("button", name="Vincular dispositivo").click()
        expect(page.get_by_role("status").first).to_contain_text(
            "El Bluetooth está apagado."
        )
        assert page.evaluate("() => window.__gymlabHeartRateFake.pairCalls") == 1
        errors.extend(console_errors)
        context.close()
        context = None
    except Exception as error:  # noqa: BLE001
        errors.append(str(error))
    finally:
        if context is not None:
            context.close()
    return errors


def main():
    os.makedirs(SHOT_DIR, exist_ok=True)
    os.makedirs(CONNECTED_SHOT_DIR, exist_ok=True)
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            errors.extend(run_active_flow(browser))
            errors.extend(run_reloj_flow(browser))
            errors.extend(run_connected_branches(browser))
        finally:
            browser.close()
    if errors:
        print("FALLO:")
        for error in errors:
            print(" -", error)
        return 1
    print("OK: F161 T8b/T9b pulso en vivo (chip, sin señal, guardado, Reloj y ya conectados)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
