"""Settings, paths and credential discovery. Secrets only ever come from the
environment (or a proxy that injects them) - never from files in the repo."""
from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent  # .../05-automation

PLATFORMS = ["ig", "fb", "threads", "bsky", "tg"]
PLATFORM_NAMES = {"ig": "Instagram", "fb": "Facebook", "threads": "Threads", "bsky": "Bluesky", "tg": "Telegram"}

PLATFORM_CREDS: dict[str, list[str]] = {
    "ig": ["IG_USER_ID", "IG_ACCESS_TOKEN"],
    "fb": ["FB_PAGE_ID", "FB_PAGE_ACCESS_TOKEN"],
    "threads": ["THREADS_USER_ID", "THREADS_ACCESS_TOKEN"],
    "bsky": ["BSKY_HANDLE", "BSKY_APP_PASSWORD"],
    "tg": ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHANNEL_ID"],
}

_PLACEHOLDERS = {"", "changeme", "replace_me", "xxx", "todo", "none", "null"}


def load_dotenv_if_present() -> None:
    try:
        from dotenv import load_dotenv
    except ImportError:  # pragma: no cover
        return
    env_file = ROOT / ".env"
    if env_file.exists():
        load_dotenv(env_file, override=False)


def env(name: str, environ: dict | None = None) -> str | None:
    """Return a credential/env value, treating empty or placeholder values as missing."""
    src = os.environ if environ is None else environ
    val = (src.get(name) or "").strip()
    if val.lower() in _PLACEHOLDERS or val.upper().startswith("YOUR_") or "REPLACE_ME" in val.upper():
        return None
    return val


@dataclass
class Settings:
    raw: dict
    root: Path = ROOT
    environ: dict = field(default_factory=lambda: dict(os.environ))

    # ---------- generic access ----------
    def get(self, dotted: str, default=None):
        cur = self.raw
        for part in dotted.split("."):
            if not isinstance(cur, dict) or part not in cur:
                return default
            cur = cur[part]
        return cur

    def _path(self, key: str, env_name: str) -> Path:
        override = env(env_name, self.environ)
        p = Path(override) if override else Path(self.get(f"paths.{key}"))
        return p if p.is_absolute() else (self.root / p).resolve()

    @property
    def content_dir(self) -> Path:
        return self._path("content_dir", "FSC_CONTENT_DIR")

    @property
    def posts_dir(self) -> Path:
        return self.content_dir / self.get("paths.posts_subdir", "posts")

    @property
    def render_dir(self) -> Path:
        return self._path("render_dir", "FSC_RENDER_DIR")

    @property
    def state_file(self) -> Path:
        return self._path("state_file", "FSC_STATE_FILE")

    @property
    def links_file(self) -> Path:
        return self._path("links_file", "FSC_LINKS_FILE")

    @property
    def local_secrets_file(self) -> Path:
        return self._path("local_secrets_file", "FSC_LOCAL_SECRETS_FILE")

    @property
    def graph_base(self) -> str:
        return f"{self.get('endpoints.graph')}/{self.get('api_versions.graph')}"

    @property
    def threads_base(self) -> str:
        return f"{self.get('endpoints.threads')}/{self.get('api_versions.threads')}"

    # ---------- credentials ----------
    def secret(self, name: str) -> str | None:
        """Env first; a refreshed token written by `refresh-tokens` (gitignored file) wins if present."""
        local = self._local_secrets().get(name)
        return local or env(name, self.environ)

    def _local_secrets(self) -> dict:
        f = self.local_secrets_file
        if f.exists():
            try:
                return json.loads(f.read_text())
            except (OSError, ValueError):
                return {}
        return {}

    def missing_creds(self, platform: str) -> list[str]:
        return [n for n in PLATFORM_CREDS[platform] if not self.secret(n)]

    def enabled(self, platform: str) -> bool:
        return not self.missing_creds(platform)


def load_settings(path: Path | None = None, environ: dict | None = None, root: Path | None = None) -> Settings:
    path = path or (ROOT / "config" / "settings.json")
    raw = json.loads(Path(path).read_text())
    return Settings(raw=raw, root=root or ROOT, environ=dict(os.environ) if environ is None else environ)
