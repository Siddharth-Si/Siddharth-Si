from __future__ import annotations

from typing import Callable

from ..context import Ctx
from ..specs import Media, Post


class Publisher:
    key = ""
    needs_public_urls = False

    def __init__(self, ctx: Ctx):
        self.ctx = ctx
        self.s = ctx.settings
        self.http = ctx.http

    def public_url(self, local) -> str:
        host = self.ctx.host
        if host is None or not host.configured():
            raise RuntimeError("media host not configured (set MEDIA_GITHUB_OWNER/MEDIA_GITHUB_REPO or MEDIA_BASE_URL)")
        url = host.url_for(local)
        if self.ctx.live and self.s.get("media_host.verify_public_before_publish", True):
            if not self.http.head_ok(url, self.key):
                raise RuntimeError(f"media URL is not publicly reachable: {url} (is the media repo public and pushed?)")
        return url

    def publish(self, post: Post, media: Media, entry: dict, checkpoint: Callable[..., None]) -> dict:
        raise NotImplementedError
