"""Instagram Graph API (Instagram API with Facebook Login), graph.facebook.com/<version>.

Carousel: child containers (is_carousel_item) -> parent CAROUSEL container -> poll -> media_publish.
Reel: REELS container (video_url, cover_url, share_to_feed, optional trial_params / audio) -> poll -> media_publish.
Resumable: the parent creation_id is checkpointed; on retry its status_code tells us whether
it was already PUBLISHED (recover the media id, never re-post) or is FINISHED (publish it)."""
from __future__ import annotations

import json

from ..http import ApiError
from .base import Publisher


class InstagramPublisher(Publisher):
    key = "ig"
    needs_public_urls = True

    def __init__(self, ctx):
        super().__init__(ctx)
        self.ig_id = self.s.secret("IG_USER_ID")
        self.token = self.s.secret("IG_ACCESS_TOKEN")
        self.base = self.s.graph_base
        self.cfg = self.s.get("instagram", {})

    def api(self, method: str, path: str, **kw):
        return self.http.request(method, f"{self.base}/{path}", platform="ig",
                                 headers={"Authorization": f"Bearer {self.token}"}, **kw)

    # ---------- helpers ----------
    def publishing_quota(self) -> tuple[int, int]:
        r = self.api("GET", f"{self.ig_id}/content_publishing_limit", params={"fields": "config,quota_usage"})
        row = (r.get("data") or [r])[0] if isinstance(r, dict) else {}
        total = int((row.get("config") or {}).get("quota_total", 100))
        used = int(row.get("quota_usage", 0))
        return used, total

    def container_status(self, cid: str) -> str:
        r = self.api("GET", cid, params={"fields": "status_code,status"})
        return str(r.get("status_code") or "").upper()

    def wait_ready(self, cid: str, video: bool) -> None:
        p = self.cfg.get("poll", {})
        interval = p.get("video_interval_s" if video else "image_interval_s", 15 if video else 3)
        tries = p.get("video_max_tries" if video else "image_max_tries", 40 if video else 20)
        last = ""
        for i in range(tries):
            r = self.api("GET", cid, params={"fields": "status_code,status"})
            last = str(r.get("status_code") or "").upper()
            if last in ("FINISHED", "PUBLISHED"):
                return
            if last in ("ERROR", "EXPIRED"):
                raise RuntimeError(f"IG container {cid} {last}: {r.get('status')}")
            self.ctx.sleep(interval)
        raise RuntimeError(f"IG container {cid} not ready after {tries} polls (last={last or 'unknown'})")

    def choose_audio(self, mood: str | None) -> dict | None:
        a = self.cfg.get("audio", {})
        if not a.get("enabled") or not mood:
            return None
        query = a.get("mood_queries", {}).get(str(mood).lower(), str(mood))
        try:
            path = a.get("search_path", "{ig_user_id}/audio_search").format(ig_user_id=self.ig_id)
            r = self.api("GET", path, params={a.get("search_query_param", "q"): query, "limit": 5})
            items = r.get("data") or []
            if items and items[0].get("id"):
                return {"audio_id": items[0]["id"]}
        except (ApiError, RuntimeError, KeyError) as e:
            self.ctx.note(f"[ig] audio search failed, posting without audio: {e}")
        return None

    def find_published(self, caption: str) -> dict | None:
        r = self.api("GET", f"{self.ig_id}/media", params={"fields": "id,caption,permalink,timestamp", "limit": 10})
        head = caption.strip()[:80]
        for m in r.get("data") or []:
            if (m.get("caption") or "").strip()[:80] == head:
                return {"media_id": m["id"], "permalink": m.get("permalink")}
        return None

    # ---------- container builders ----------
    def build_carousel(self, post, media) -> str:
        if not 2 <= len(media.images) <= 10:
            raise RuntimeError(f"carousel needs 2-10 images, got {len(media.images)}")
        alts = post.alt_texts(len(media.images))
        children = []
        for img, alt in zip(media.images, alts):
            data = {"image_url": self.public_url(img), "is_carousel_item": "true"}
            if self.cfg.get("send_alt_text", True) and alt:
                data["alt_text"] = alt[:1000]
            children.append(self.api("POST", f"{self.ig_id}/media", data=data)["id"])
        for c in children:
            self.wait_ready(c, video=False)
        parent = {"media_type": "CAROUSEL", "children": ",".join(children), "caption": post.final_caption()}
        if self.cfg.get("is_ai_generated"):
            parent["is_ai_generated"] = "true"  # set on the carousel container only
        return self.api("POST", f"{self.ig_id}/media", data=parent)["id"]

    def build_reel(self, post, media) -> str:
        if not media.video or not media.cover:
            raise RuntimeError("reel needs reel.mp4 and cover.jpg")
        data = {
            "media_type": "REELS",
            "video_url": self.public_url(media.video),
            "cover_url": self.public_url(media.cover),
            "caption": post.final_caption(),
            "share_to_feed": "true" if self.cfg.get("share_reels_to_feed", True) else "false",
        }
        if self.cfg.get("is_ai_generated"):
            data["is_ai_generated"] = "true"
        trial = self.cfg.get("trial_reels", {})
        if post.spec.get("trial_reel") and trial.get("enabled", True):
            data["trial_params"] = json.dumps({"graduation_strategy": trial.get("graduation_strategy", "SS_PERFORMANCE")})
        audio = self.choose_audio(post.spec.get("audio_mood"))
        if audio:
            data[self.cfg.get("audio", {}).get("container_param", "audio_configuration")] = json.dumps(audio)
        return self.api("POST", f"{self.ig_id}/media", data=data)["id"]

    # ---------- main ----------
    def publish(self, post, media, entry, checkpoint) -> dict:
        video = post.kind == "reel"
        cid = entry.get("creation_id")
        if cid:
            st = self.container_status(cid)
            if st == "PUBLISHED":
                found = self.find_published(post.final_caption())
                if found:
                    return {**found, "creation_id": cid, "recovered": True}
                raise RuntimeError(f"container {cid} is PUBLISHED but media not found; check manually")
            if st not in ("FINISHED", "IN_PROGRESS"):
                cid = None  # expired/error -> rebuild
        if not cid:
            used, total = self.publishing_quota()
            if used >= total:
                raise RuntimeError(f"IG content_publishing_limit reached ({used}/{total} in 24h)")
            cid = self.build_reel(post, media) if video else self.build_carousel(post, media)
            checkpoint(creation_id=cid)
        self.wait_ready(cid, video=video)
        media_id = self.api("POST", f"{self.ig_id}/media_publish", data={"creation_id": cid})["id"]
        checkpoint(creation_id=cid, media_id=media_id)
        permalink = None
        try:
            permalink = self.api("GET", media_id, params={"fields": "permalink"}).get("permalink")
        except ApiError:
            pass
        return {"creation_id": cid, "media_id": media_id, "permalink": permalink}
