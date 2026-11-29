"""Telegram Bot API: sendMediaGroup (carousel, <=10 photos) / sendVideo (reel) to the
channel, uploading local files directly. Also used for private health alerts."""
from __future__ import annotations

import contextlib
import json
import mimetypes

from ..specs import truncate
from .base import Publisher


def tg_caption(post, limit: int = 1024) -> str:
    body = post.caption_without_hashtags()
    tags = " ".join(post.hashtags[:5])
    room = limit - (len(tags) + 2 if tags else 0)
    body = truncate(body, max(room, 100))
    return truncate(f"{body}\n\n{tags}" if tags else body, limit)


class TelegramPublisher(Publisher):
    key = "tg"

    def __init__(self, ctx):
        super().__init__(ctx)
        self.base = f"{self.s.get('endpoints.telegram')}/bot{self.s.secret('TELEGRAM_BOT_TOKEN')}"
        self.chat = self.s.secret("TELEGRAM_CHANNEL_ID")
        self.limit = self.s.get("telegram.caption_max", 1024)

    def publish(self, post, media, entry, checkpoint) -> dict:
        cap = tg_caption(post, self.limit)
        with contextlib.ExitStack() as stack:
            if post.kind == "carousel":
                items, files = [], {}
                for i, img in enumerate(media.images[:10]):
                    key = f"p{i}"
                    files[key] = (img.name, stack.enter_context(open(img, "rb")), mimetypes.guess_type(img.name)[0] or "image/jpeg")
                    item = {"type": "photo", "media": f"attach://{key}"}
                    if i == 0:
                        item["caption"] = cap
                    items.append(item)
                r = self.http.request("POST", f"{self.base}/sendMediaGroup", platform="tg",
                                      data={"chat_id": self.chat, "media": json.dumps(items)}, files=files)
                res = r.get("result")
                ids = [m.get("message_id") for m in res] if isinstance(res, list) else [res.get("message_id")]
                return {"message_ids": ids}
            files = {"video": (media.video.name, stack.enter_context(open(media.video, "rb")), "video/mp4")}
            data = {"chat_id": self.chat, "caption": cap, "supports_streaming": "true"}
            if media.cover:
                files["cover_file"] = (media.cover.name, stack.enter_context(open(media.cover, "rb")), "image/jpeg")
                data["cover"] = "attach://cover_file"
            r = self.http.request("POST", f"{self.base}/sendVideo", platform="tg", data=data, files=files)
            return {"message_ids": [r.get("result", {}).get("message_id")]}


def send_alert(ctx, text: str) -> bool:
    """Send a private message to TELEGRAM_ALERT_CHAT_ID. Returns True if sent (or would be, in dry-run)."""
    s = ctx.settings
    token, chat = s.secret("TELEGRAM_BOT_TOKEN"), s.secret("TELEGRAM_ALERT_CHAT_ID")
    if not token or not chat:
        print("[health] TELEGRAM_BOT_TOKEN/TELEGRAM_ALERT_CHAT_ID not set; alert printed only")
        return False
    url = f"{s.get('endpoints.telegram')}/bot{token}/sendMessage"
    chunks = [text[i:i + 4000] for i in range(0, len(text), 4000)] or [""]
    for c in chunks:
        ctx.http.request("POST", url, platform="tg-alert",
                         data={"chat_id": chat, "text": c, "disable_web_page_preview": "true"})
    return True
