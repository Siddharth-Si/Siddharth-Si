"""Public URL mapping for rendered media. Instagram, Facebook and Threads fetch
media from a PUBLIC URL, so the repo/site behind these URLs must be public.
Telegram and Bluesky upload the local file directly and do not need this."""
from __future__ import annotations

from pathlib import Path
from urllib.parse import quote

from .config import Settings, env


class MediaHost:
    kind = "abstract"

    def __init__(self, render_dir: Path):
        self.render_dir = Path(render_dir)

    def rel(self, local: Path) -> str:
        return Path(local).resolve().relative_to(self.render_dir.resolve()).as_posix()

    def url_for(self, local: Path) -> str:  # pragma: no cover - interface
        raise NotImplementedError

    def configured(self) -> bool:  # pragma: no cover - interface
        raise NotImplementedError


class GithubRawHost(MediaHost):
    kind = "github_raw"

    def __init__(self, render_dir: Path, owner: str, repo: str, branch: str = "main", prefix: str = "media"):
        super().__init__(render_dir)
        self.owner, self.repo, self.branch, self.prefix = owner, repo, branch or "main", (prefix or "").strip("/")

    def configured(self) -> bool:
        return bool(self.owner and self.repo)

    def url_for(self, local: Path) -> str:
        path = "/".join(p for p in (self.prefix, self.rel(local)) if p)
        return f"https://raw.githubusercontent.com/{self.owner}/{self.repo}/{self.branch}/{quote(path)}"


class BaseUrlHost(MediaHost):
    kind = "base_url"

    def __init__(self, render_dir: Path, base_url: str):
        super().__init__(render_dir)
        self.base_url = (base_url or "").rstrip("/")

    def configured(self) -> bool:
        return self.base_url.startswith("https://")

    def url_for(self, local: Path) -> str:
        return f"{self.base_url}/{quote(self.rel(local))}"


def make_host(settings: Settings) -> MediaHost:
    e = settings.environ
    cfg = settings.get("media_host", {})
    kind = env("MEDIA_HOST_KIND", e) or cfg.get("kind", "github_raw")
    if kind == "base_url":
        return BaseUrlHost(settings.render_dir, env("MEDIA_BASE_URL", e) or cfg.get("base_url", ""))
    if kind == "github_raw":
        return GithubRawHost(settings.render_dir,
                             env("MEDIA_GITHUB_OWNER", e) or cfg.get("github_owner", ""),
                             env("MEDIA_GITHUB_REPO", e) or cfg.get("github_repo", ""),
                             env("MEDIA_GITHUB_BRANCH", e) or cfg.get("github_branch", "main"),
                             env("MEDIA_PATH_PREFIX", e) or cfg.get("path_prefix", "media"))
    raise ValueError(f"unknown MEDIA_HOST_KIND {kind!r} (use github_raw or base_url)")
