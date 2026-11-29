"""Configuration loaded from environment variables (and an optional .env file)."""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

# instagram/05-autoposter/autoposter/config.py -> repo root is three levels up.
PACKAGE_DIR = Path(__file__).resolve().parent
AUTOPOSTER_DIR = PACKAGE_DIR.parent
DEFAULT_REPO_ROOT = AUTOPOSTER_DIR.parent.parent

DEFAULT_API_VERSION = "v26.0"


def _load_dotenv() -> None:
    try:
        from dotenv import load_dotenv
    except ImportError:  # python-dotenv is optional at runtime
        return
    load_dotenv(AUTOPOSTER_DIR / ".env", override=False)


def _bool(value: str | None, default: bool = False) -> bool:
    if value is None or value == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


@dataclass
class Config:
    repo_root: Path = DEFAULT_REPO_ROOT
    calendar_path: Path = Path("instagram/02-content/calendar.csv")
    state_path: Path = AUTOPOSTER_DIR / "state.json"

    # Instagram API
    ig_user_id: str = ""
    access_token: str = ""
    # graph.instagram.com  -> "Instagram API with Instagram Login" (recommended)
    # graph.facebook.com   -> "Instagram API with Facebook Login" (via a Facebook Page)
    api_host: str = "graph.instagram.com"
    api_version: str = DEFAULT_API_VERSION

    # Media hosting
    media_host: str = "github_raw"  # github_raw | base_url
    github_owner: str = ""
    github_repo: str = ""
    github_branch: str = "main"
    media_base_url: str = ""

    # Reels
    reel_upload: str = "url"  # url | resumable
    reel_share_to_feed: bool = True

    # Polling
    poll_interval_s: float = 10.0
    poll_timeout_s: float = 600.0

    extra: dict = field(default_factory=dict)

    def resolve(self, rel: str | Path) -> Path:
        p = Path(rel)
        return p if p.is_absolute() else (self.repo_root / p)

    @property
    def calendar_file(self) -> Path:
        return self.resolve(self.calendar_path)

    @property
    def graph_base(self) -> str:
        return f"https://{self.api_host}/{self.api_version}"

    @classmethod
    def from_env(cls, load_env_file: bool = True) -> "Config":
        if load_env_file:
            _load_dotenv()
        env = os.environ
        cfg = cls()
        if env.get("REPO_ROOT"):
            cfg.repo_root = Path(env["REPO_ROOT"]).expanduser().resolve()
        if env.get("CALENDAR_PATH"):
            cfg.calendar_path = Path(env["CALENDAR_PATH"])
        if env.get("STATE_PATH"):
            cfg.state_path = Path(env["STATE_PATH"])
        cfg.ig_user_id = env.get("IG_USER_ID", "").strip()
        cfg.access_token = env.get("IG_ACCESS_TOKEN", "").strip()
        cfg.api_host = env.get("IG_API_HOST", cfg.api_host).strip() or cfg.api_host
        cfg.api_version = env.get("IG_API_VERSION", cfg.api_version).strip() or cfg.api_version
        cfg.media_host = env.get("MEDIA_HOST", cfg.media_host).strip() or cfg.media_host
        cfg.github_owner = env.get("GITHUB_RAW_OWNER", "").strip()
        cfg.github_repo = env.get("GITHUB_RAW_REPO", "").strip()
        cfg.github_branch = env.get("GITHUB_RAW_BRANCH", cfg.github_branch).strip() or "main"
        cfg.media_base_url = env.get("MEDIA_BASE_URL", "").strip()
        cfg.reel_upload = env.get("REEL_UPLOAD", cfg.reel_upload).strip() or "url"
        cfg.reel_share_to_feed = _bool(env.get("REEL_SHARE_TO_FEED"), True)
        if env.get("POLL_INTERVAL_S"):
            cfg.poll_interval_s = float(env["POLL_INTERVAL_S"])
        if env.get("POLL_TIMEOUT_S"):
            cfg.poll_timeout_s = float(env["POLL_TIMEOUT_S"])
        return cfg
