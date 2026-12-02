"""Live progress for long requests, shown as one updating status line in the UI.

The frontend sends a random task_id with a long request and polls GET /api/progress/{task_id}
while it waits; the work reports through a Progress object.
"""
from __future__ import annotations

import threading
import time
from typing import Any

_lock = threading.Lock()
_tasks: dict[str, dict[str, Any]] = {}
_MAX_AGE_SECONDS = 3600


class Progress:
    def __init__(self, task_id: str | None):
        self.task_id = task_id

    def __call__(self, message: str, done: int | None = None, total: int | None = None) -> None:
        if not self.task_id:
            return
        with _lock:
            _tasks[self.task_id] = {"message": message, "done": done, "total": total, "updated": time.time()}

    def stage(self, total: int, message: str) -> "Counter":
        return Counter(self, total, message)


class Counter:
    """Thread-safe step counter for work done in a pool."""

    def __init__(self, progress: Progress, total: int, message: str):
        self.progress = progress
        self.total = total
        self.done = 0
        self.lock = threading.Lock()
        progress(message, 0, total)

    def step(self, message: str) -> None:
        with self.lock:
            self.done += 1
            done = self.done
        self.progress(message, done, self.total)


def get(task_id: str) -> dict[str, Any] | None:
    with _lock:
        cutoff = time.time() - _MAX_AGE_SECONDS
        for stale in [key for key, value in _tasks.items() if value["updated"] < cutoff]:
            del _tasks[stale]
        return dict(_tasks[task_id]) if task_id in _tasks else None


NO_PROGRESS = Progress(None)
