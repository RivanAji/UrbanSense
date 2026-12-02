"""Entry point for the packaged backend that the desktop shell starts.

    urbansense-core --port 8765

The shell also sets URBANSENSE_DATA_DIR, API_TOKEN and MOCK_PROCESSING=false.
"""
from __future__ import annotations

import argparse
import multiprocessing

import uvicorn


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()

    from app.main import app

    uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="warning")


if __name__ == "__main__":
    # Needed for frozen apps on Windows when any library spawns worker processes.
    multiprocessing.freeze_support()
    main()
