# Propósito: corre las pruebas de navegador de cuentas con UN solo servidor Vite ya caliente (en frío la primera carga tarda más de un minuto y daba fallos por tiempo); cada prueba con su tiempo, su resultado y su registro.
# Cubre: F150 U6–U7 (recorridos de cuentas contra Supabase local) · Ejecutar: python tests/e2e/sincronizacion/run_all.py [cierre:upload datos:now copia cuenta ...]
"""Sin argumentos corre todo. `prueba:parte` limita a una parte (ONLY). Supabase local debe estar arriba."""
import os
import subprocess
import sys
import tempfile
import time
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

from playwright.sync_api import sync_playwright  # noqa: E402

import test_sincronizacion_cuenta as base  # noqa: E402

FILES = {
    "cierre": "test_vinculacion_cierre.py",
    "datos": "test_vinculacion_datos.py",
    "copia": "test_vinculacion_copia.py",
    "cuenta": "test_sincronizacion_cuenta.py",
}
ALL = ["cierre:probing", "cierre:copying", "cierre:merging", "cierre:linked", "cierre:upload", "datos", "copia", "cuenta"]
WARM_ROUTES = ["/", "/mas", "/entrenar", "/historial", "/peso-corporal", "/nutricion", "/rutinas", "/logros", "/ajustes", "/cuenta/iniciar-sesion"]


def warm():
    started = time.time()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        page = browser.new_context().new_page()
        page.add_init_script("localStorage.setItem('gymlab.dev.accountsUi', '1')")
        for route in WARM_ROUTES:
            page.goto(f"{base.BASE}{route}", wait_until="load", timeout=300000)
            page.wait_for_timeout(1500)
        browser.close()
    print(f"servidor caliente en {time.time() - started:.0f} s", flush=True)


def main():
    wanted = sys.argv[1:] or ALL
    if not base.stack_up():
        print("SKIP: Supabase local no está arriba")
        return 0
    if not base.port_free(base.BASE_PORT):
        print(f"ERROR: puerto {base.BASE_PORT} ocupado")
        return 2
    logs = Path(os.environ.get("E2E_LOGS") or tempfile.mkdtemp(prefix="gymlab-cuentas-"))
    logs.mkdir(parents=True, exist_ok=True)
    print(f"registros en {logs}", flush=True)
    url, key = base.read_stack_env()
    proc, log_fh = base.start_dev_server(url, key, logs / "vite.log", force=True)
    failed = 0
    try:
        if not base.wait_http(base.BASE, timeout=180):
            print("ERROR: Vite no respondió")
            return 2
        warm()
        for number, item in enumerate(wanted, 1):
            name, _, only = item.partition(":")
            env = {**os.environ, "E2E_REUSE_VITE": "1", "PYTHONIOENCODING": "utf-8", "ONLY": only}
            log = logs / f"{number:02d}-{item.replace(':', '-')}.log"
            started = time.time()
            with open(log, "w", encoding="utf-8") as out:
                code = subprocess.run([sys.executable, str(HERE / FILES[name])], env=env, stdout=out, stderr=subprocess.STDOUT, timeout=1200).returncode
            text = log.read_text(encoding="utf-8", errors="replace").splitlines()
            summary = [line for line in text if "RESULTADO" in line or "TODO OK" in line]
            print(f"{'OK  ' if code == 0 else 'FALLA'} {time.time() - started:5.0f}s {item} {summary[-1] if summary else ''}", flush=True)
            if code != 0:
                failed += 1
                for line in sorted({line[:300] for line in text if line.startswith("FAIL")})[:4]:
                    print(f"      {line}", flush=True)
    finally:
        base.stop_dev_server(proc, log_fh)
    print(f"{len(wanted) - failed}/{len(wanted)} en verde", flush=True)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
