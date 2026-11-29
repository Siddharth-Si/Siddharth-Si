"""Persistent JSON state (state/state.json). No secrets are stored here, so the
file can be committed to keep state across ephemeral cloud sessions.
Dry-run never saves."""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone
from pathlib import Path

MAX_FAILURES = 100
MAX_RUNS = 60


def utcnow_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def _empty() -> dict:
    return {
        "version": 1,
        "posts": {},          # post_id -> platform -> {status, ids..., attempts, last_error, at}
        "media_index": {},    # ig media id -> post_id
        "comments": {"replied": {}, "dm_sent": {}, "dm_pending": {}, "dm_skipped": {}, "skipped": {}, "rotation": {}, "used_per_media": {}},
        "tokens": {},         # name -> {expires_at, checked_at, refreshed_at, valid}
        "last_success": {},   # platform -> iso
        "failures": [],       # [{at, platform, post_id, command, error}]
        "runs": [],
    }


class State:
    def __init__(self, path: Path, live: bool):
        self.path = Path(path)
        self.live = live
        self.data = _empty()
        if self.path.exists():
            try:
                loaded = json.loads(self.path.read_text())
                base = _empty()
                base.update(loaded)
                for k, v in _empty()["comments"].items():
                    base["comments"].setdefault(k, v)
                self.data = base
            except ValueError as e:
                raise RuntimeError(f"state file {self.path} is corrupt: {e}. Fix or move it aside.") from e

    # ---------- persistence ----------
    def save(self) -> None:
        if not self.live:
            return
        self.path.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.path.with_suffix(".json.tmp")
        tmp.write_text(json.dumps(self.data, indent=2, sort_keys=True, ensure_ascii=False))
        os.replace(tmp, self.path)

    # ---------- posts ----------
    def post_entry(self, post_id: str, platform: str) -> dict:
        return self.data["posts"].setdefault(post_id, {}).setdefault(platform, {"status": "pending", "attempts": 0})

    def is_done(self, post_id: str, platform: str) -> bool:
        return self.data["posts"].get(post_id, {}).get(platform, {}).get("status") in ("published", "skipped_manual")

    def mark(self, post_id: str, platform: str, status: str, /, **fields) -> dict:
        e = self.post_entry(post_id, platform)
        e.update(fields)
        e["status"] = status
        e["at"] = utcnow_iso()
        if status == "published":
            self.data["last_success"][platform] = e["at"]
            e.pop("last_error", None)
        self.save()
        return e

    # ---------- failures / runs ----------
    def add_failure(self, platform: str, error: str, post_id: str | None = None, command: str = "") -> None:
        self.data["failures"].append({"at": utcnow_iso(), "platform": platform, "post_id": post_id,
                                      "command": command, "error": str(error)[:600]})
        self.data["failures"] = self.data["failures"][-MAX_FAILURES:]
        self.save()

    def add_run(self, command: str, ok: bool, summary: str = "") -> None:
        self.data["runs"].append({"at": utcnow_iso(), "command": command, "ok": ok, "summary": summary[:300]})
        self.data["runs"] = self.data["runs"][-MAX_RUNS:]
        self.save()
