#!/usr/bin/env bash
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

export PYTHONPATH="${REPO_ROOT}/libs:${REPO_ROOT}/libs/ZenSVI-main/src:${PYTHONPATH:-}"

PYTHON_BIN="${PYTHON_BIN:-python3}"
if [[ "${PYTHON_BIN}" == */* ]]; then
  PYTHON_BIN="$(cd "$(dirname "${PYTHON_BIN}")" && pwd)/$(basename "${PYTHON_BIN}")"
fi

"${PYTHON_BIN}" - <<'PY'
import importlib.util
import os

checks = {
    "streetlevel": "streetlevel",
    "zensvi": "zensvi",
}
for label, module_name in checks.items():
    status = "ok" if importlib.util.find_spec(module_name) else "missing"
    print(f"[urbansense] local lib {label}: {status}")
print(f"[urbansense] PYTHONPATH={os.environ.get('PYTHONPATH', '')}")
PY

cd "${REPO_ROOT}/backend"
exec "${PYTHON_BIN}" -m uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
