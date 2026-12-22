"""Corre varios e2e con un solo servidor caliente y resume el resultado.

Uso (desde gymlab-app/):
    python tests/e2e/scripts/run_suite.py smoke            # conjunto de tests/e2e/smoke.txt
    python tests/e2e/scripts/run_suite.py all              # todos los tests/e2e/**/test_*.py
    python tests/e2e/scripts/run_suite.py tests/e2e/pasos  # una carpeta o archivos sueltos

Arranca (o reutiliza) un servidor dev y lo calienta una sola vez (el primer
arranque en frío tarda ~35 s); los tests cuya cabecera pide `--mode preview`
corren contra `vite preview` del build (requiere `npm run build`). Requiere
PLAYWRIGHT_BROWSERS_PATH. Sale con 1 si algún test falla.
"""
import argparse
import glob
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from scripts.with_server import (  # noqa: E402
    DEFAULT_PORT,
    PREVIEW_PORT,
    start_dev_server,
    stop_dev_server,
    wait_for_server,
)

E2E_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SMOKE_FILE = os.path.join(E2E_DIR, "smoke.txt")


def resolve(targets):
    files = []
    for target in targets:
        if target == "smoke":
            with open(SMOKE_FILE, encoding="utf-8") as fh:
                lines = [ln.split("#")[0].strip() for ln in fh]
            files += [os.path.join(E2E_DIR, ln) for ln in lines if ln]
        elif target == "all":
            files += glob.glob(os.path.join(E2E_DIR, "**", "test_*.py"), recursive=True)
        elif os.path.isdir(target):
            files += glob.glob(os.path.join(target, "**", "test_*.py"), recursive=True)
        else:
            files.append(target)
    return sorted({os.path.normpath(f) for f in files})


def needs_preview(path):
    with open(path, encoding="utf-8") as fh:
        head = fh.read(2000)
    return "--mode preview" in head


def warm(port, timeout_s=120):
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        page.goto(f"http://localhost:{port}/", timeout=timeout_s * 1000)
        page.wait_for_selector("#root > *", timeout=timeout_s * 1000)
        browser.close()


def run_group(files, port, mode):
    if not files:
        return []
    proc = None
    if not wait_for_server(port, timeout=3):
        proc = start_dev_server(port, mode)
        if not wait_for_server(port, timeout=90):
            stop_dev_server(proc)
            return [(f, "server", 0.0) for f in files]
    try:
        warm(port)
        results = []
        env = {**os.environ, "E2E_PORT": str(port), "PYTHONIOENCODING": "utf-8"}
        for path in files:
            start = time.time()
            run = subprocess.run([sys.executable, path], env=env, capture_output=True,
                                 text=True, encoding="utf-8", errors="replace")
            code = run.returncode
            results.append((path, "ok" if code == 0 else f"exit {code}", time.time() - start))
            print(f"{'OK  ' if code == 0 else 'FAIL'} {time.time() - start:6.1f}s {os.path.relpath(path, E2E_DIR)}", flush=True)
            if code != 0:
                tail = (run.stdout + run.stderr).strip().splitlines()[-12:]
                print("\n".join(f"      | {line}" for line in tail), flush=True)
        return results
    finally:
        stop_dev_server(proc)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("targets", nargs="+")
    ap.add_argument("--port", type=int, default=DEFAULT_PORT)
    ap.add_argument("--preview-port", type=int, default=PREVIEW_PORT)
    args = ap.parse_args()

    files = resolve(args.targets)
    preview = [f for f in files if needs_preview(f)]
    dev = [f for f in files if f not in preview]
    results = run_group(dev, args.port, "dev") + run_group(preview, args.preview_port, "preview")

    failed = [r for r in results if r[1] != "ok"]
    print(f"\n{len(results) - len(failed)}/{len(results)} OK")
    for path, status, _ in failed:
        print(f"  FAIL ({status}) {os.path.relpath(path, E2E_DIR)}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
